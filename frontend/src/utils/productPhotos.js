export const productPresets = [
  {name:"Basmati Rice",category_name:"Rice & grains",unit:"BAG"},
  {name:"Rice",category_name:"Rice & grains",unit:"BAG"},
  {name:"Maida Flour",category_name:"Flour & atta",unit:"KG"},
  {name:"Wheat Flour",category_name:"Flour & atta",unit:"KG"},
  {name:"Cooking Oil",category_name:"Edible oils",unit:"BOTTLE"},
  {name:"Sunflower Oil",category_name:"Edible oils",unit:"BOTTLE"},
  {name:"Sugar",category_name:"Sugar & sweeteners",unit:"BAG"},
  {name:"Toor Dal",category_name:"Dal & pulses",unit:"KG"},
  {name:"Moong Dal",category_name:"Dal & pulses",unit:"KG"},
  {name:"Masoor Dal",category_name:"Dal & pulses",unit:"KG"},
];

export const productNamePresets = [
  ...productPresets,
  {name:"Besan Flour",category_name:"Flour & atta",unit:"KG"},
  {name:"Urad Dal",category_name:"Dal & pulses",unit:"KG"},
  {name:"Chana Dal",category_name:"Dal & pulses",unit:"KG"},
  {name:"Mustard Oil",category_name:"Edible oils",unit:"BOTTLE"},
  {name:"Groundnut Oil",category_name:"Edible oils",unit:"BOTTLE"},
  {name:"Poha",category_name:"Rice & grains",unit:"KG"},
  {name:"Semolina (Sooji)",category_name:"Flour & atta",unit:"KG"},
  {name:"Iodized Salt",category_name:"Salt & seasonings",unit:"KG"},
  {name:"Turmeric Powder",category_name:"Spices",unit:"PACKET"},
  {name:"Red Chilli Powder",category_name:"Spices",unit:"PACKET"},
  {name:"Cumin Seeds",category_name:"Spices",unit:"PACKET"},
  {name:"Tea",category_name:"Beverages",unit:"PACKET"},
  {name:"Biscuits",category_name:"Snacks",unit:"PACKET"},
];
const representativePhotos = [
  { label: "Flour", file: "flour", keywords: /\b(flours?|maida|atta|besan|aata)\b/i },
  { label: "Rice", file: "rice", keywords: /\b(rice|basmati|paddy)\b/i },
  { label: "Sugar", file: "sugar", keywords: /\b(sugars?|cheeni)\b/i },
  { label: "Dal and lentils", file: "lentils", keywords: /\b(dal|daal|dhal|lentils?|pulses?|toor|moong|masoor|urad|arhar)\b/i },
  { label: "Cooking oil", file: "oil", keywords: /\b(oils?|ghee|vanaspati)\b/i },
].map(photo => ({ ...photo, src: `/images/products/${photo.file}.jpg` }));

export function suggestProductPhotos(product) {
  const name = (product?.name || product?.product_name || "").trim();
  if (!name) return [];
  return representativePhotos.filter(photo => photo.keywords.test(name));
}

export function isRepresentativePhoto(source) {
  return representativePhotos.some(photo => photo.src === source);
}

export function automaticProductPhoto(product) {
  return suggestProductPhotos(product)[0]?.src || null;
}
export async function prepareProductPhoto(file) {
  if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP photo.');
  if(file.size>10*1024*1024)throw Error('Choose a photo smaller than 10 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=await new Promise((resolve,reject)=>{const element=new Image();element.onload=()=>resolve(element);element.onerror=()=>reject(Error('This photo could not be opened. Try another image.'));element.src=url;});
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>40000000)throw Error('Choose a smaller photo (up to 40 megapixels).');
    const scale=Math.min(1,900/image.naturalWidth,900/image.naturalHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');if(!context)throw Error('Photo processing is unavailable in this browser.');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.65,.5,.35]){const result=canvas.toDataURL('image/jpeg',quality);if(result.length<460000)return result;}
    throw Error('This photo is too detailed. Try a smaller or simpler image.');
  }finally{URL.revokeObjectURL(url);}
}
