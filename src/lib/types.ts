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
  /** Cancelled bills stay in the books (audit) but stop counting. Never deleted. */
  voidedAt?: number;
  voidedBy?: string;
  voidReason?: string;
  /** When the bill was shared on WhatsApp (radar flags unsent voice bills) */
  sharedAt?: number;
  /** "khata mein daal do" → credit; "nakad sauda" → paid in cash on the spot */
  terms?: "credit" | "cash" | "upi";
  urgent?: boolean;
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
  /** Bill this payment is for. Without it, payments settle the oldest bills first. */
  billId?: string;
  /**
   * Cash in hand and gateway-confirmed payments are verified. UPI/cheque that
   * someone only *said* was paid stays unverified until the owner checks it.
   */
  verified?: boolean;
  verifiedBy?: string;
  voidedAt?: number;
  voidedBy?: string;
  updatedAt?: number;
}

/** Append-only stock movement. On-hand stock = opening stock + sum(moves). */
export interface StockMove {
  id: string;
  productId: string;
  delta: number;
  reason: "delivery" | "dispatch" | "count" | "receive" | "return";
  ref?: string;
  at: number;
  by?: string;
  note?: string;
}

/** Append-only audit trail: who did what, when, from where. */
export interface AuditEvent {
  id: string;
  at: number;
  by?: string;
  type:
    | "order.create" | "order.void" | "order.share" | "payment.create" | "payment.verify" | "payment.void"
    | "delivery.update" | "visit.create" | "stock.count" | "memory.learn" | "memory.approve" | "memory.revoke" | "import"
    | "rate.set" | "rate.approve" | "rate.revoke";
  source?: "voice" | "manual" | "gateway" | "sync" | "seed" | "delivery";
  summary: string;
  ref?: string;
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
  /** normalised key used for matching */
  phrase: string;
  /** what was actually said, for display ("laal sabun") */
  spoken?: string;
  /**
   * product / retailer: a name → catalogue item or shop
   * unit:   a local unit word → `value` packets (targetId = productId, or "*" for any)
   * phrase: a business expression → a meaning (targetId = "credit" | "cash" | "upi" | "urgent")
   */
  kind: "product" | "retailer" | "unit" | "phrase";
  targetId: string;
  at: number;
  /** Who taught it. Owner's corrections are approved immediately; others wait for approval. */
  by?: string;
  status?: "approved" | "pending" | "revoked";
  reviewedBy?: string;
  reviewedAt?: number;
  /** The full sentence the correction came from (for explainability) */
  example?: string;
  uses?: number;
  /** unit terms: how many packets one of this unit holds */
  value?: number;
}

/** A shop's negotiated price for a product (owner-approved before it is used on bills). */
export interface ShopRate {
  id: string;
  retailerId: string;
  productId: string;
  price: number;
  at: number;
  by?: string;
  status: "approved" | "pending" | "revoked";
  reviewedBy?: string;
  reviewedAt?: number;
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
