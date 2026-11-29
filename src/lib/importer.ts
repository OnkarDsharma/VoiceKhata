"use client";

// Catalogue / party import from CSV, Excel (incl. Tally exports) or a photo of a
// rate list (OCR, runs in the browser). Columns are auto-detected by header name.

import type { Product, Retailer } from "./types";

export type Grid = string[][];
export type Kind = "products" | "retailers";

export const FIELDS: Record<Kind, { key: string; label: string; required?: boolean; syn: string[] }[]> = {
  products: [
    { key: "name", label: "Item name", required: true, syn: ["item", "item name", "name", "particulars", "product", "product name", "description", "stock item", "sku", "सामान", "माल"] },
    { key: "price", label: "Rate (excl. GST)", required: true, syn: ["rate", "price", "selling price", "sale rate", "dealer price", "ptr", "rate per unit", "basic rate", "दाम", "रेट"] },
    { key: "gst", label: "GST %", syn: ["gst", "gst rate", "gst %", "tax", "tax rate", "igst rate", "gst rate %", "integrated tax rate"] },
    { key: "hsn", label: "HSN", syn: ["hsn", "hsn/sac", "hsn code", "hsn sac", "sac"] },
    { key: "unit", label: "Unit", syn: ["unit", "units", "uom", "unit of measure", "per", "base unit"] },
    { key: "pack", label: "Pack", syn: ["pack", "packing", "pack size", "case size", "conversion"] },
    { key: "stock", label: "Stock", syn: ["stock", "qty", "quantity", "closing stock", "closing qty", "closing balance", "balance", "opening stock"] },
    { key: "reorder", label: "Reorder level", syn: ["reorder", "reorder level", "min stock", "minimum stock", "reorder qty"] },
    { key: "aliases", label: "Other names", syn: ["alias", "aliases", "other names", "nickname", "local name", "also called"] },
    { key: "brand", label: "Brand", syn: ["brand", "company", "manufacturer", "under", "stock group", "group"] },
  ],
  retailers: [
    { key: "name", label: "Shop name", required: true, syn: ["party", "party name", "shop", "shop name", "retailer", "customer", "customer name", "name", "ledger", "ledger name", "दुकान"] },
    { key: "owner", label: "Owner", syn: ["owner", "contact person", "proprietor", "contact name"] },
    { key: "area", label: "Area / beat", syn: ["area", "locality", "address", "city", "beat", "route", "location"] },
    { key: "phone", label: "Mobile", syn: ["phone", "mobile", "mobile no", "mobile number", "contact", "whatsapp", "phone no"] },
    { key: "gstin", label: "GSTIN", syn: ["gstin", "gst no", "gstin/uin", "gst number", "gstin uin", "gst in"] },
    { key: "aliases", label: "Other names", syn: ["alias", "aliases", "other names", "nickname"] },
  ],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%/ऀ-ॿ ]/g, " ").replace(/\s+/g, " ").trim();

/** Find the header row (Tally exports have title rows above it) and map columns. */
export function detect(grid: Grid, kind: Kind): { headerRow: number; mapping: Record<string, number> } {
  let best = { headerRow: 0, mapping: {} as Record<string, number>, score: -1 };
  for (let r = 0; r < Math.min(12, grid.length); r++) {
    const row = grid[r].map((c) => norm(String(c ?? "")));
    const mapping: Record<string, number> = {};
    let score = 0;
    for (const f of FIELDS[kind]) {
      const idx = row.findIndex((c) => c && f.syn.some((s) => c === s));
      const loose = idx >= 0 ? idx : row.findIndex((c) => c && f.syn.some((s) => s.length > 3 && c.includes(s)));
      if (loose >= 0 && !Object.values(mapping).includes(loose)) { mapping[f.key] = loose; score += idx >= 0 ? 2 : 1; }
    }
    if (score > best.score) best = { headerRow: r, mapping, score };
  }
  return { headerRow: best.headerRow, mapping: best.mapping };
}

const num = (v: string | undefined) => {
  const m = String(v ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
};
const unitOf = (v: string | undefined) => String(v ?? "").replace(/[\d.,\s]+/g, " ").trim().split(/[\s/]+/).pop()?.toLowerCase() || "";
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9ऀ-ॿ]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || Math.random().toString(36).slice(2, 8);

export function toProducts(grid: Grid, headerRow: number, map: Record<string, number>): Product[] {
  const out: Product[] = [];
  const seen = new Set<string>();
  for (const row of grid.slice(headerRow + 1)) {
    const get = (k: string) => (map[k] != null ? String(row[map[k]] ?? "").trim() : "");
    const name = get("name");
    const price = num(get("price"));
    if (!name || !Number.isFinite(price) || price <= 0 || /^(total|grand total)/i.test(name)) continue;
    let id = slug(name);
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const stockRaw = get("stock");
    const stock = num(stockRaw);
    const gst = num(get("gst"));
    out.push({
      id, name, nameHi: name, brand: get("brand") || name.split(" ")[0], unit: (get("unit") || unitOf(stockRaw) || unitOf(get("price")) || "pcs").toLowerCase(),
      pack: get("pack"), price, gst: Number.isFinite(gst) ? gst : 5, hsn: get("hsn").replace(/\D/g, ""),
      stock: Number.isFinite(stock) ? stock : 0, reorder: Number.isFinite(num(get("reorder"))) ? num(get("reorder")) : 5,
      aliases: get("aliases").split(/[,;|]/).map((a) => a.trim().toLowerCase()).filter(Boolean),
    });
  }
  return out;
}

export function toRetailers(grid: Grid, headerRow: number, map: Record<string, number>): Retailer[] {
  const out: Retailer[] = [];
  const seen = new Set<string>();
  for (const row of grid.slice(headerRow + 1)) {
    const get = (k: string) => (map[k] != null ? String(row[map[k]] ?? "").trim() : "");
    const name = get("name");
    if (!name || /^(total|grand total)/i.test(name)) continue;
    let id = `r-${slug(name)}`;
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const gstin = get("gstin").toUpperCase().replace(/\s/g, "");
    out.push({
      id, name, nameHi: name, owner: get("owner"), area: get("area"),
      phone: get("phone").replace(/\D/g, "").slice(-10) || undefined,
      gstin: gstin.length === 15 ? gstin : undefined, stateCode: gstin.length === 15 ? gstin.slice(0, 2) : undefined,
      aliases: [name.split(" ")[0].toLowerCase(), ...get("aliases").split(/[,;|]/).map((a) => a.trim().toLowerCase()).filter(Boolean)],
    });
  }
  return out;
}

export async function readFile(file: File): Promise<Grid> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    const { readSheet } = await import("read-excel-file/browser");
    const data = await readSheet(file);
    return data.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c == null ? "" : String(c))));
  }
  const Papa = (await import("papaparse")).default;
  const text = await file.text();
  return Papa.parse<string[]>(text, { skipEmptyLines: true }).data;
}

/** OCR a photographed rate list (Hindi + English), entirely in the browser. */
export async function readPhoto(file: File, onProgress?: (p: number) => void): Promise<Grid> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["eng", "hin"], 1, {
    logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") onProgress?.(m.progress); },
  });
  const { data } = await worker.recognize(file);
  await worker.terminate();
  const rows: Grid = [["Item", "Stock", "Rate"]];
  for (const line of data.text.split("\n")) {
    const l = line.replace(/[|₹]/g, " ").replace(/\s+/g, " ").trim();
    const nums = [...l.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", "."));
    const name = l.replace(/\d+(?:[.,]\d+)?/g, "").replace(/[-:=x×@/]+$/g, "").trim();
    if (name.length < 2 || !nums.length) continue;
    rows.push([name, nums.length > 1 ? nums[0] : "", nums[nums.length - 1]]);
  }
  return rows;
}

export function template(kind: Kind) {
  const rows = kind === "products"
    ? [["Item name", "Rate", "GST %", "HSN", "Unit", "Pack", "Stock", "Reorder level", "Other names"], ["Parle-G 80g", "215", "5", "1905", "carton", "48 x 80g", "64", "20", "parle; glucose biscuit"]]
    : [["Shop name", "Owner", "Area", "Mobile", "GSTIN", "Other names"], ["Sharma General Store", "Ramesh Sharma", "Vijay Nagar", "9800000000", "", "sharma ji"]];
  return rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
}
