export type Lang = "hi" | "en";

export interface Product {
  id: string;
  name: string;
  nameHi: string;
  brand: string;
  /** Selling unit, e.g. carton, box, bag */
  unit: string;
  /** What one unit contains, e.g. "48 × 80g" */
  pack: string;
  /** Price per unit, excluding GST (₹) */
  price: number;
  gst: number;
  hsn: string;
  stock: number;
  reorder: number;
  aliases: string[];
}

export interface Retailer {
  id: string;
  name: string;
  nameHi: string;
  owner: string;
  area: string;
  aliases: string[];
}

export interface OrderItem {
  productId: string;
  qty: number;
  price: number;
  gst: number;
}

export interface Order {
  id: string;
  invoiceNo: string;
  retailerId: string;
  items: OrderItem[];
  createdAt: number;
  source: "voice" | "manual" | "seed";
  transcript?: string;
}

export interface Payment {
  id: string;
  retailerId: string;
  amount: number;
  mode: "cash" | "upi" | "cheque";
  createdAt: number;
  source: "voice" | "manual" | "seed";
}

export interface Opening {
  retailerId: string;
  amount: number;
  date: number;
}

export interface Distributor {
  name: string;
  owner: string;
  address: string;
  gstin: string;
  phone: string;
  upi: string;
}

export interface LearnedAlias {
  phrase: string;
  kind: "product" | "retailer";
  targetId: string;
  at: number;
}

export interface VoiceLog {
  id: string;
  at: number;
  transcript: string;
  kinds: string[];
  corrected: boolean;
}
