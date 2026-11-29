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
  updatedAt?: number;
}

export interface Retailer {
  id: string;
  name: string;
  nameHi: string;
  owner: string;
  area: string;
  aliases: string[];
  phone?: string;
  gstin?: string;
  /** GST state code, e.g. "23" for Madhya Pradesh */
  stateCode?: string;
  pin?: string;
  updatedAt?: number;
}

export type Role = "owner" | "salesman" | "delivery";

export interface User {
  id: string;
  name: string;
  role: Role;
  /** 4-digit PIN, stored hashed */
  pinHash: string;
  phone?: string;
  active: boolean;
  updatedAt?: number;
}

export interface Visit {
  id: string;
  retailerId: string;
  userId: string;
  at: number;
  outcome: "order" | "no_order" | "follow_up" | "closed";
  note: string;
  followUpAt?: number;
  updatedAt?: number;
}

export interface Delivery {
  orderId: string;
  status: "pending" | "out" | "delivered" | "failed";
  userId?: string;
  at?: number;
  cashCollected?: number;
  /** small PNG data URL of the retailer's signature */
  signature?: string;
  note?: string;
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
  source: "voice" | "manual" | "seed" | "sync";
  transcript?: string;
  createdBy?: string;
  /** ms from first word spoken to order confirmed (pilot metric) */
  captureMs?: number;
  delivery?: Delivery;
  updatedAt?: number;
}

export interface Payment {
  id: string;
  retailerId: string;
  amount: number;
  mode: "cash" | "upi" | "cheque" | "link";
  createdAt: number;
  source: "voice" | "manual" | "seed" | "delivery" | "gateway" | "sync";
  createdBy?: string;
  ref?: string;
  updatedAt?: number;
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
  city: string;
  pin: string;
  gstin: string;
  /** GST state code, derived from GSTIN */
  stateCode: string;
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
  userId?: string;
  engine?: "browser" | "cloud" | "local" | "typed";
}
