// GST helpers: GSTIN validation (with checksum), state codes, and e-invoice
// JSON in the shape of the GST INV-01 schema (v1.1) used by the IRP.

import { lineTotals, orderTotals, r2 } from "./domain";
import type { Distributor, Order, Product, Retailer } from "./types";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function gstinCheckChar(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(first14[i]);
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateGstin(g: string): { ok: boolean; reason?: string; stateCode?: string } {
  const s = g.trim().toUpperCase();
  if (!s) return { ok: false, reason: "empty" };
  if (!GSTIN_RE.test(s)) return { ok: false, reason: "format" };
  if (!STATES[s.slice(0, 2)]) return { ok: false, reason: "state" };
  if (gstinCheckChar(s.slice(0, 14)) !== s[14]) return { ok: false, reason: "checksum" };
  return { ok: true, stateCode: s.slice(0, 2) };
}

/** Build a checksum-valid demo GSTIN for a state + PAN-like body. */
export const demoGstin = (state: string, body = "AAAAA0000A1Z") => `${state}${body}${gstinCheckChar(state + body)}`;

export const STATES: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
  "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana",
  "37": "Andhra Pradesh", "38": "Ladakh",
};

export const isInterState = (d: Distributor, r: Retailer) => !!r.stateCode && r.stateCode !== d.stateCode;

const UQC: Record<string, string> = { carton: "CTN", box: "BOX", bag: "BAG", peti: "BOX", crate: "OTH", pcs: "PCS", piece: "PCS", dozen: "DOZ" };

const ddmmyyyy = (ts: number) => {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

/** e-invoice payload for B2B invoices (retailer must have a GSTIN). */
export function eInvoiceJson(o: Order, r: Retailer, d: Distributor, products: Record<string, Product>) {
  const inter = isInterState(d, r);
  const tot = orderTotals(o);
  return {
    Version: "1.1",
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N", IgstOnIntra: "N" },
    DocDtls: { Typ: "INV", No: o.invoiceNo, Dt: ddmmyyyy(o.createdAt) },
    SellerDtls: { Gstin: d.gstin, LglNm: d.name, Addr1: d.address.slice(0, 100), Loc: d.city || "Indore", Pin: Number(d.pin) || 452001, Stcd: d.stateCode },
    BuyerDtls: {
      Gstin: r.gstin ?? "URP", LglNm: r.name, Pos: r.stateCode ?? d.stateCode, Addr1: `${r.area}`.slice(0, 100),
      Loc: d.city || "Indore", Pin: Number(r.pin) || Number(d.pin) || 452001, Stcd: r.stateCode ?? d.stateCode,
    },
    ItemList: o.items.map((it, i) => {
      const p = products[it.productId];
      const l = lineTotals(it);
      return {
        SlNo: String(i + 1), PrdDesc: p?.name ?? it.productId, IsServc: "N", HsnCd: p?.hsn ?? "", Qty: it.qty, Unit: UQC[p?.unit ?? ""] ?? "OTH",
        UnitPrice: it.price, TotAmt: l.taxable, AssAmt: l.taxable, GstRt: it.gst,
        IgstAmt: inter ? l.tax : 0, CgstAmt: inter ? 0 : r2(l.tax / 2), SgstAmt: inter ? 0 : r2(l.tax / 2), TotItemVal: l.total,
      };
    }),
    ValDtls: {
      AssVal: tot.taxable, CgstVal: inter ? 0 : tot.cgst, SgstVal: inter ? 0 : tot.sgst, IgstVal: inter ? tot.tax : 0,
      RndOffAmt: tot.roundOff, TotInvVal: tot.total,
    },
  };
}
