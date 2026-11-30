import { demoGstin } from "@/lib/gst";
import type { Distributor, Product, Retailer } from "@/lib/types";

// Demo catalogue for an Indore FMCG distributor. Prices are per piece (approx.
// retail MRP); `pack` gives the case size, so "10 peti" = 10 × case size pieces.
// GST rates follow the post-Sept-2025 slabs and are indicative only.
export const PRODUCTS: Product[] = [
  { id: "parleg-80", name: "Parle-G 80g", nameHi: "पारले-जी 80 ग्राम", brand: "Parle", unit: "pcs", pack: "48 × 80g", price: 20, gst: 5, hsn: "1905", stock: 3072, reorder: 960, aliases: ["parle g", "parle", "parle ji", "parle chhota", "glucose biscuit"] },
  { id: "parleg-250", name: "Parle-G 250g Family Pack", nameHi: "पारले-जी 250 ग्राम फैमिली पैक", brand: "Parle", unit: "pcs", pack: "24 × 250g", price: 50, gst: 5, hsn: "1905", stock: 432, reorder: 360, aliases: ["parle g family", "parle family pack", "parle 250"] },
  { id: "monaco", name: "Parle Monaco 75g", nameHi: "मोनाको", brand: "Parle", unit: "pcs", pack: "48 × 75g", price: 20, gst: 5, hsn: "1905", stock: 1440, reorder: 480, aliases: ["monaco", "monako"] },
  { id: "goodday", name: "Britannia Good Day 60g", nameHi: "गुड डे", brand: "Britannia", unit: "pcs", pack: "60 × 60g", price: 15, gst: 5, hsn: "1905", stock: 1560, reorder: 600, aliases: ["good day", "gud de", "goodday"] },
  { id: "marie", name: "Britannia Marie Gold", nameHi: "मैरी गोल्ड", brand: "Britannia", unit: "pcs", pack: "48 × 75g", price: 15, gst: 5, hsn: "1905", stock: 1056, reorder: 480, aliases: ["marie", "marie gold", "mari gold", "meri gold"] },
  { id: "maggi", name: "Maggi Masala Noodles 70g", nameHi: "मैगी", brand: "Nestle", unit: "pcs", pack: "96 × 70g", price: 15, gst: 5, hsn: "1902", stock: 576, reorder: 1152, aliases: ["maggi", "maggie", "megi", "magi", "noodles"] },
  { id: "yippee", name: "Sunfeast Yippee Noodles", nameHi: "यिप्पी", brand: "ITC", unit: "pcs", pack: "60 × 65g", price: 15, gst: 5, hsn: "1902", stock: 1200, reorder: 480, aliases: ["yippee", "yippie", "yipi"] },
  { id: "lifebuoy", name: "Lifebuoy Soap 100g", nameHi: "लाइफबॉय साबुन", brand: "HUL", unit: "pcs", pack: "48 × 100g", price: 35, gst: 5, hsn: "3401", stock: 672, reorder: 384, aliases: ["lifebuoy", "lifeboy", "laifboy", "lifebuoy sabun"] },
  { id: "lux", name: "Lux Soap 100g", nameHi: "लक्स साबुन", brand: "HUL", unit: "pcs", pack: "48 × 100g", price: 40, gst: 5, hsn: "3401", stock: 576, reorder: 384, aliases: ["lux", "laks", "lux sabun"] },
  { id: "surf", name: "Surf Excel Easy Wash 1kg", nameHi: "सर्फ एक्सेल", brand: "HUL", unit: "pcs", pack: "12 × 1kg", price: 140, gst: 18, hsn: "3402", stock: 192, reorder: 72, aliases: ["surf", "surf excel", "sarf", "sarf excel"] },
  { id: "wheel", name: "Wheel Detergent 1kg", nameHi: "व्हील पाउडर", brand: "HUL", unit: "pcs", pack: "20 × 1kg", price: 75, gst: 18, hsn: "3402", stock: 80, reorder: 120, aliases: ["wheel", "vheel", "wheel powder", "wil"] },
  { id: "vim", name: "Vim Bar 200g", nameHi: "विम बार", brand: "HUL", unit: "pcs", pack: "60 × 200g", price: 30, gst: 18, hsn: "3402", stock: 660, reorder: 300, aliases: ["vim", "vim bar", "bartan sabun"] },
  { id: "colgate", name: "Colgate Strong Teeth 200g", nameHi: "कोलगेट", brand: "Colgate", unit: "pcs", pack: "36 × 200g", price: 120, gst: 5, hsn: "3306", stock: 324, reorder: 144, aliases: ["colgate", "kolgate", "manjan", "toothpaste"] },
  { id: "closeup", name: "Closeup Red Hot 150g", nameHi: "क्लोज़अप", brand: "HUL", unit: "pcs", pack: "36 × 150g", price: 105, gst: 5, hsn: "3306", stock: 252, reorder: 144, aliases: ["closeup", "close up", "klojap"] },
  { id: "clinic", name: "Clinic Plus Shampoo Sachet", nameHi: "क्लिनिक प्लस", brand: "HUL", unit: "pcs", pack: "256 × sachet (16 strips × 16)", price: 2, gst: 5, hsn: "3305", stock: 6400, reorder: 2048, aliases: ["clinic plus", "clinic", "shampoo", "klinik"] },
  { id: "parachute", name: "Parachute Coconut Oil 250ml", nameHi: "पैराशूट तेल", brand: "Marico", unit: "pcs", pack: "36 × 250ml", price: 110, gst: 5, hsn: "1513", stock: 288, reorder: 144, aliases: ["parachute", "parashoot", "nariyal tel", "coconut oil"] },
  { id: "tatatea", name: "Tata Tea Premium 250g", nameHi: "टाटा चाय", brand: "Tata", unit: "pcs", pack: "40 × 250g", price: 145, gst: 5, hsn: "0902", stock: 400, reorder: 160, aliases: ["tata tea", "tata chai", "chai patti", "tata premium"] },
  { id: "redlabel", name: "Brooke Bond Red Label 250g", nameHi: "रेड लेबल", brand: "HUL", unit: "pcs", pack: "40 × 250g", price: 150, gst: 5, hsn: "0902", stock: 240, reorder: 160, aliases: ["red label", "redlabel", "red lebal"] },
  { id: "nescafe", name: "Nescafe Classic 50g", nameHi: "नेस्कैफे", brand: "Nestle", unit: "pcs", pack: "24 × 50g", price: 180, gst: 5, hsn: "2101", stock: 120, reorder: 72, aliases: ["nescafe", "coffee", "neskafe"] },
  { id: "fortune", name: "Fortune Sunflower Oil 1L", nameHi: "फॉर्च्यून तेल", brand: "Adani Wilmar", unit: "pcs", pack: "10 × 1L", price: 160, gst: 5, hsn: "1512", stock: 200, reorder: 80, aliases: ["fortune", "fortune oil", "sunflower", "refined"] },
  { id: "dhara", name: "Dhara Mustard Oil 1L", nameHi: "धारा सरसों तेल", brand: "Dhara", unit: "pcs", pack: "10 × 1L", price: 175, gst: 5, hsn: "1514", stock: 30, reorder: 60, aliases: ["dhara", "sarson tel", "mustard oil", "sarso"] },
  { id: "tatasalt", name: "Tata Salt 1kg", nameHi: "टाटा नमक", brand: "Tata", unit: "pcs", pack: "25 × 1kg", price: 28, gst: 0, hsn: "2501", stock: 1000, reorder: 250, aliases: ["tata salt", "namak", "tata namak", "salt"] },
  { id: "aashirvaad", name: "Aashirvaad Atta 10kg", nameHi: "आशीर्वाद आटा", brand: "ITC", unit: "bag", pack: "1 × 10kg", price: 470, gst: 5, hsn: "1101", stock: 35, reorder: 10, aliases: ["aashirvaad", "ashirvad", "atta", "aata"] },
  { id: "sugar", name: "Madhur Sugar 1kg", nameHi: "मधुर चीनी", brand: "Madhur", unit: "pcs", pack: "30 × 1kg", price: 45, gst: 5, hsn: "1701", stock: 450, reorder: 180, aliases: ["sugar", "cheeni", "chini", "shakkar", "madhur"] },
  { id: "lays", name: "Lay's Classic Salted 52g", nameHi: "लेज़", brand: "PepsiCo", unit: "pcs", pack: "48 × 52g", price: 20, gst: 5, hsn: "2005", stock: 912, reorder: 384, aliases: ["lays", "lay's", "les", "chips"] },
  { id: "kurkure", name: "Kurkure Masala Munch", nameHi: "कुरकुरे", brand: "PepsiCo", unit: "pcs", pack: "48 × 40g", price: 10, gst: 5, hsn: "2106", stock: 1008, reorder: 384, aliases: ["kurkure", "kurkurey"] },
  { id: "bhujia", name: "Haldiram Aloo Bhujia 200g", nameHi: "हल्दीराम भुजिया", brand: "Haldiram", unit: "pcs", pack: "30 × 200g", price: 55, gst: 5, hsn: "2106", stock: 270, reorder: 120, aliases: ["haldiram", "bhujia", "aloo bhujia", "namkeen"] },
  { id: "coke", name: "Coca-Cola 750ml", nameHi: "कोका कोला", brand: "Coca-Cola", unit: "pcs", pack: "24 × 750ml", price: 40, gst: 40, hsn: "2202", stock: 288, reorder: 120, aliases: ["coke", "coca cola", "cold drink", "thanda"] },
  { id: "dairymilk", name: "Cadbury Dairy Milk 13g", nameHi: "डेयरी मिल्क", brand: "Mondelez", unit: "pcs", pack: "56 × 13g", price: 10, gst: 5, hsn: "1806", stock: 952, reorder: 336, aliases: ["dairy milk", "dairymilk", "cadbury", "chocolate", "deri milk"] },
  { id: "amulghee", name: "Amul Ghee 1L", nameHi: "अमूल घी", brand: "Amul", unit: "pcs", pack: "12 × 1L", price: 650, gst: 5, hsn: "0405", stock: 48, reorder: 36, aliases: ["amul ghee", "ghee", "amul", "ghi"] },
];

export const RETAILERS: Retailer[] = [
  { id: "r01", gstin: demoGstin("23", "AAAPS1111K1Z"), name: "Sharma General Store", nameHi: "शर्मा जनरल स्टोर", owner: "Ramesh Sharma", area: "Vijay Nagar", aliases: ["sharma", "sharma ji", "sharma general"], stateCode: "23" },
  { id: "r02", name: "Gupta Kirana", nameHi: "गुप्ता किराना", owner: "Sunil Gupta", area: "Palasia", aliases: ["gupta", "gupta ji", "gupta kirana"] },
  { id: "r03", name: "Verma Provision Store", nameHi: "वर्मा प्रोविज़न स्टोर", owner: "Anil Verma", area: "Rajwada", aliases: ["verma", "verma ji", "varma"] },
  { id: "r04", gstin: demoGstin("23", "AABCJ2222M1Z"), name: "Jain Super Mart", nameHi: "जैन सुपर मार्ट", owner: "Mahesh Jain", area: "Sapna Sangeeta", aliases: ["jain", "jain ji", "jain mart"] },
  { id: "r05", gstin: demoGstin("23", "AAAPA3333R1Z"), name: "Agrawal Traders", nameHi: "अग्रवाल ट्रेडर्स", owner: "Rohit Agrawal", area: "Bhawarkua", aliases: ["agrawal", "agarwal", "aggarwal"] },
  { id: "r06", name: "Patel Kirana Bhandar", nameHi: "पटेल किराना भंडार", owner: "Kiran Patel", area: "Khajrana", aliases: ["patel", "patel bhai", "patel ji"] },
  { id: "r07", name: "Khan General Store", nameHi: "ख़ान जनरल स्टोर", owner: "Imran Khan", area: "Azad Nagar", aliases: ["khan", "khan bhai", "khan sahab"] },
  { id: "r08", name: "Yadav Dairy & Kirana", nameHi: "यादव डेयरी एंड किराना", owner: "Suresh Yadav", area: "Musakhedi", aliases: ["yadav", "yadav ji", "yadav dairy"] },
  { id: "r09", name: "Mishra Stores", nameHi: "मिश्रा स्टोर्स", owner: "Alok Mishra", area: "Annapurna", aliases: ["mishra", "mishra ji"] },
  { id: "r10", gstin: demoGstin("23", "AAFFS4444B1Z"), name: "Singh Brothers", nameHi: "सिंह ब्रदर्स", owner: "Gurpreet Singh", area: "Rajendra Nagar", aliases: ["singh", "singh brothers", "sardar ji"] },
  { id: "r11", name: "Maheshwari Kirana", nameHi: "माहेश्वरी किराना", owner: "Pooja Maheshwari", area: "Sudama Nagar", aliases: ["maheshwari", "maheshvari"] },
  { id: "r12", gstin: demoGstin("23", "AAAPS5555D1Z"), name: "Soni Super Store", nameHi: "सोनी सुपर स्टोर", owner: "Deepak Soni", area: "MG Road", aliases: ["soni", "soni ji", "sony"] },
  { id: "r13", name: "Rathore Provision", nameHi: "राठौर प्रोविज़न", owner: "Vikram Rathore", area: "Bengali Square", aliases: ["rathore", "rathor", "rathod"] },
  { id: "r14", name: "Choudhary Mart", nameHi: "चौधरी मार्ट", owner: "Ravi Choudhary", area: "Nipania", aliases: ["choudhary", "chaudhary", "chaudhri"] },
  { id: "r15", name: "Bansal Kirana", nameHi: "बंसल किराना", owner: "Neha Bansal", area: "Scheme 54", aliases: ["bansal", "bansal ji"] },
];

export const DEFAULT_DISTRIBUTOR: Distributor = {
  name: "Rajesh Traders",
  owner: "Rajesh",
  address: "12, Siyaganj Main Road",
  city: "Indore",
  pin: "452007",
  gstin: demoGstin("23"),
  stateCode: "23",
  phone: "",
  upi: "rajeshtraders@demo",
};

/** Every demo retailer is in Madhya Pradesh (state 23) unless edited. */
export const withState = (r: Retailer): Retailer => ({ stateCode: "23", ...r });
