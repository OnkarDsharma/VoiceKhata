"use client";

/** Width the invoice is laid out at before it is captured — close to A4 at 96 dpi, so the PDF reads like a paper bill on any phone. */
const SHEET_PX = 760;

/**
 * Renders the on-screen invoice sheet into an A4 PDF file.
 * The sheet is cloned off-screen at a fixed width, captured as an image and placed on as many A4 pages as it needs.
 */
export async function invoicePdf(sheet: HTMLElement, fileName: string): Promise<File> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);

  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${SHEET_PX}px;pointer-events:none;`;
  const clone = sheet.cloneNode(true) as HTMLElement;
  clone.style.cssText = "width:100%;margin:0;border:0;border-radius:0;box-shadow:none;padding:32px;";
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    const canvas = await toCanvas(clone, {
      backgroundColor: "#ffffff",
      pixelRatio: 2,
      cacheBust: true,
      filter: (n) => !(n instanceof HTMLElement && n.classList.contains("no-print")),
    });

    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const imgW = pageW - margin * 2;
    const usableH = pageH - margin * 2;
    // canvas pixels that fit on one page at this scale
    const sliceH = Math.floor((usableH / imgW) * canvas.width);

    for (let y = 0, page = 0; y < canvas.height; y += sliceH, page++) {
      const h = Math.min(sliceH, canvas.height - y);
      const part = document.createElement("canvas");
      part.width = canvas.width;
      part.height = h;
      part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      if (page > 0) pdf.addPage();
      pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, imgW, (h / canvas.width) * imgW);
    }

    return new File([pdf.output("blob")], fileName, { type: "application/pdf" });
  } finally {
    host.remove();
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** True when the phone can hand the PDF straight to WhatsApp & co. through the share sheet. */
export function canSharePdf() {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] });
  } catch {
    return false;
  }
}
