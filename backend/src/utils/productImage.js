const validateProductImage = value => {
  if (value == null || value === '') return null;
  if (catalogPhotos.has(value)) return value;
  if (typeof value !== 'string' || value.length > 700000) throw Object.assign(Error('Use a product photo smaller than 500 KB'),{status:400});
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match || match[2].length%4!==0)throw Object.assign(Error('Upload a JPEG, PNG or WebP product photo'),{status:400});
  const bytes=Buffer.from(match[2],'base64');
  const valid=(match[1]==='jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)
    ||(match[1]==='png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    ||(match[1]==='webp'&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP');
  if(!valid||bytes.length<20||bytes.length>512000)throw Object.assign(Error('Use a valid JPEG, PNG or WebP photo up to 500 KB'),{status:400});
  return value;
};
const catalogPhotos = new Set(["flour", "rice", "sugar", "lentils", "oil"]
  .map(name => `/images/products/${name}.jpg`));

module.exports={validateProductImage};
