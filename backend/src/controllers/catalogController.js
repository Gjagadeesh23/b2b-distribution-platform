const pool = require('../config/db');
const { validateProductImage } = require('../utils/productImage');
const { isValidUUID } = require('../utils/validation');
const invalid = (status,message) => { const error=new Error(message);error.status=status;throw error; };
const text = (value,label,max,required=false) => {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max) invalid(400,`${label} ${required?'is required and ':''}must be at most ${max} characters`);
  return value.trim();
};
const decimal = (value,label,min,max,places) => {
  if (!['string','number'].includes(typeof value) || String(value).trim()==='' || !Number.isFinite(Number(value))) invalid(400,`${label} must be a valid number`);
  const number=Number(value),factor=10**places;
  if(number<min||number>max||Math.abs(number*factor-Math.round(number*factor))>0.00001) invalid(400,`${label} must be between ${min} and ${max}, with at most ${places} decimal places`);
  return number;
};

const createCatalogController = db => {
  const getCategories = async (req,res) => {
    try { const result=await db.query('SELECT id,name FROM categories ORDER BY name');return res.json({categories:result.rows}); }
    catch(error){console.error('Get categories failed:',error);return res.status(500).json({message:'Unable to load categories'});}
  };
  const createListing = newProduct => async(req,res) => {
    let client,started=false;
    try {
      if(!req.user?.userId)invalid(401,'Authentication required');
      if(req.user.role!=='DEALER'||!isValidUUID(req.dealer?.id))invalid(403,'A verified dealer account is required');
      const body=req.body||{};
      const photo=validateProductImage(body.image_url);
      const price=decimal(body.selling_price,'Selling price',0.01,9999999999.99,2);
      const sku=text(body.sku,'SKU',100);
      const stock=newProduct?decimal(body.initial_stock??0,'Opening stock',0,999999999,0):0;
      let productId=body.product_id,details;
      if(newProduct){
        details={name:text(body.name,'Product name',255,true),brand:text(body.brand,'Brand',255),description:text(body.description,'Description',2000),unit:text(body.unit,'Unit',50,true).toUpperCase(),categoryName:text(body.category_name,'Category',150,!body.category_id),pack:decimal(body.pack_size,'Pack size',0.001,999999999.999,3),gst:decimal(body.gst_rate??0,'GST rate',0,100,2)};
        if(body.category_id&&!isValidUUID(body.category_id))invalid(400,'Select a valid category');
      }else if(!isValidUUID(productId))invalid(400,'Select a valid catalog product');
      client=await db.connect();await client.query('BEGIN');started=true;
      const dealer=await client.query("SELECT id FROM dealers WHERE id=$1 AND owner_user_id=$2 AND verification_status='VERIFIED' FOR UPDATE",[req.dealer.id,req.user.userId]);
      if(!dealer.rows.length)invalid(403,'Verified dealer profile not found');
      if(newProduct){
        const identity=JSON.stringify([details.name.toLowerCase(),details.brand.toLowerCase(),details.unit,details.pack]);
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['product:'+identity]);
        const duplicate=await client.query(`SELECT id FROM products WHERE LOWER(TRIM(name))=$1 AND LOWER(TRIM(COALESCE(brand,'')))=$2 AND UPPER(TRIM(unit))=$3 AND pack_size=$4`,[details.name.toLowerCase(),details.brand.toLowerCase(),details.unit,details.pack]);
        if(duplicate.rows.length)invalid(409,'This product already exists in the shared catalog. Choose it under Existing product instead of creating a duplicate.');
        let categoryId=body.category_id;
        if(categoryId){const category=await client.query('SELECT id FROM categories WHERE id=$1',[categoryId]);if(!category.rows.length)invalid(404,'Category not found');}
        else{
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['category:'+details.categoryName.toLowerCase()]);
          const category=await client.query('SELECT id FROM categories WHERE LOWER(TRIM(name))=$1 ORDER BY created_at LIMIT 1',[details.categoryName.toLowerCase()]);
          categoryId=category.rows[0]?.id;
          if(!categoryId)categoryId=(await client.query('INSERT INTO categories (name) VALUES ($1) RETURNING id',[details.categoryName])).rows[0].id;
        }
        productId=(await client.query(`INSERT INTO products (category_id,name,brand,description,unit,pack_size,gst_rate) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,[categoryId,details.name,details.brand||null,details.description||null,details.unit,details.pack,details.gst])).rows[0].id;
      }else{
        const product=await client.query("SELECT id FROM products WHERE id=$1 AND status='ACTIVE'",[productId]);if(!product.rows.length)invalid(404,'Active catalog product not found');
      }
      const existing=await client.query('SELECT id,status FROM dealer_products WHERE dealer_id=$1 AND product_id=$2 FOR UPDATE',[req.dealer.id,productId]);
      if(existing.rows[0]?.status==='ACTIVE')invalid(409,'This product is already in your catalog');
      let listing;
      if(existing.rows.length)listing=(await client.query("UPDATE dealer_products SET selling_price=$1,sku=$2,status='ACTIVE',updated_at=NOW() WHERE id=$3 RETURNING *",[price,sku||null,existing.rows[0].id])).rows[0];
      else listing=(await client.query('INSERT INTO dealer_products (dealer_id,product_id,selling_price,sku) VALUES ($1,$2,$3,$4) RETURNING *',[req.dealer.id,productId,price,sku||null])).rows[0];
      if (photo) { await client.query('UPDATE dealer_products SET image_url=$1 WHERE id=$2',[photo,listing.id]); listing.image_url=photo; }
      await client.query('INSERT INTO inventory (dealer_product_id,physical_quantity) VALUES ($1,$2) ON CONFLICT (dealer_product_id) DO NOTHING',[listing.id,stock]);
      if(stock>0)await client.query(`INSERT INTO inventory_transactions (dealer_product_id,transaction_type,quantity,reference_type,reference_id,previous_quantity,new_quantity,created_by) VALUES ($1,'STOCK_IN',$2,'PRODUCT',$1,0,$2,$3)`,[listing.id,stock,req.user.userId]);
      await client.query('COMMIT');started=false;
      return res.status(existing.rows.length?200:201).json({message:newProduct?'New product created and added to your catalog':existing.rows.length?'Product reactivated in your catalog':'Product added to your catalog',dealer_product:listing});
    }catch(error){
      if(started)try{await client.query('ROLLBACK');}catch(rollback){console.error('Catalog rollback failed:',rollback);}
      if(!error.status)console.error('Catalog creation failed:',error);
      return res.status(error.status||500).json({message:error.status?error.message:'Unable to add this product. Please try again.'});
    }finally{client?.release();}
  };
  const updateProductImage=async(req,res)=>{
    try{
      if(!req.user?.userId||req.user.role!=='DEALER'||!req.dealer?.id)return res.status(403).json({message:'Verified dealer access required'});
      if(!isValidUUID(req.params.dealerProductId))return res.status(400).json({message:'Invalid product ID'});
      if(!Object.hasOwn(req.body||{},'image_url'))return res.status(400).json({message:'A product photo is required'});
      const photo=validateProductImage(req.body.image_url);
      const result=await db.query("UPDATE dealer_products dp SET image_url=$1,updated_at=NOW() FROM dealers d WHERE dp.id=$2 AND dp.dealer_id=$3 AND d.id=dp.dealer_id AND d.owner_user_id=$4 AND d.verification_status='VERIFIED' RETURNING dp.id,dp.image_url",[photo,req.params.dealerProductId,req.dealer.id,req.user.userId]);
      if(!result.rows.length)return res.status(404).json({message:'Product not found in your catalog'});
      return res.json({message:photo?'Product photo updated':'Automatic product image restored',dealer_product:result.rows[0]});
    }catch(error){if(!error.status)console.error('Product photo update failed:',error);return res.status(error.status||500).json({message:error.status?error.message:'Unable to save the product photo'});}
  };
  return {getCategories,createNewDealerProduct:createListing(true),addExistingDealerProduct:createListing(false),updateProductImage};
};
module.exports={...createCatalogController(pool),createCatalogController};
