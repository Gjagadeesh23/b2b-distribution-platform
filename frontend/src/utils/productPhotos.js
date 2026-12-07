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
export function automaticProductPhoto(product) {
  const name=String(product?.name||product?.product_name||'').toLowerCase();
  const category=/\b(flour|maida|atta)\b/.test(name)?'flour':/\b(rice|basmati)\b/.test(name)?'rice':/\b(sugar)\b/.test(name)?'sugar':/\b(dal|lentils?|pulses?)\b/.test(name)?'lentils':/\b(oil|ghee)\b/.test(name)?'oil':null;
  return category?`/images/products/${category}.jpg`:null;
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
