// Small, dependency-free OOXML/ZIP writer for browser downloads. ZIP entries are stored losslessly.
export type ReportBlock = { kind: "title" | "h1" | "h2" | "p"; text: string } | { kind: "table"; headers: string[]; rows: (string | number)[][] };
const encoder = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(bytes: Uint8Array) { let crc = 0xffffffff; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
export function reportZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const filename = encoder.encode(name), data = typeof content === "string" ? encoder.encode(content) : content;
    const crc = crc32(data);
    const header = new Uint8Array(30 + filename.length), h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 33, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, filename.length, true); header.set(filename, 30);
    const record = new Uint8Array(46 + filename.length), c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 33, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, filename.length, true); c.setUint32(42, offset, true); record.set(filename, 46);
    local.push(header, data); central.push(record); offset += header.length + data.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, central.length, true); e.setUint16(10, central.length, true); e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
  const result = new Uint8Array(offset + centralSize + end.length); let cursor = 0;
  for (const part of [...local, ...central, end]) { result.set(part, cursor); cursor += part.length; }
  return result;
}
const xml = (value: string | number) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const run = (text: string | number, bold = false, small = false) => `<w:r><w:rPr>${bold ? "<w:b/>" : ""}${small ? '<w:sz w:val="20"/>' : ""}</w:rPr>${String(text).split(/\r?\n/).map((line, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${xml(line)}</w:t>`).join("")}</w:r>`;
function paragraph(text: string, style = "Normal") { return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${run(text)}</w:p>`; }
export function reportDocx(blocks: ReportBlock[]): Uint8Array {
  const content = blocks.map((block) => {
    if (block.kind !== "table") return paragraph(block.text, { title: "Title", h1: "Heading1", h2: "Heading2", p: "Normal" }[block.kind]);
    const width = Math.floor(9360 / block.headers.length);
    const rows = [block.headers, ...block.rows];
    return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((edge) => `<w:${edge} w:val="single" w:sz="4" w:color="D9D9D9"/>`).join("")}</w:tblBorders><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${block.headers.map(() => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>${rows.map((row, index) => `<w:tr><w:trPr>${index === 0 ? "<w:tblHeader/>" : ""}</w:trPr>${row.map((cell) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${index === 0 ? '<w:shd w:fill="E8E8E8"/>' : ""}<w:vAlign w:val="top"/></w:tcPr><w:p><w:pPr><w:spacing w:after="20"/>${index === 0 ? "<w:keepNext/>" : ""}${typeof cell === "number" ? '<w:jc w:val="right"/>' : ""}</w:pPr>${run(cell, index === 0, true)}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>${paragraph("")}`;
  }).join("");
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  return reportZip({
    "[Content_Types].xml": `${declaration}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
    "_rels/.rels": `${declaration}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `${declaration}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="footer" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
    "word/document.xml": `${declaration}<w:document ${w} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${content}<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": `${declaration}<w:styles ${w}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[["Title", "Title", 36, -1], ["Heading1", "heading 1", 30, 0], ["Heading2", "heading 2", 26, 1]].map(([id, name, size, level]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/>${Number(level) >= 0 ? `<w:outlineLvl w:val="${level}"/>` : ""}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/><w:color w:val="000000"/></w:rPr></w:style>`).join("")}</w:styles>`,
    "word/footer1.xml": `${declaration}<w:ftr ${w}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run("Page ", false, true)}<w:fldSimple w:instr="PAGE">${run("1", false, true)}</w:fldSimple></w:p></w:ftr>`
  });
}
export function blocksMarkdown(blocks: ReportBlock[]) {
  const cell = (v: string | number) => String(v).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  return blocks.map((block) => block.kind === "table"
    ? [block.headers, block.headers.map(() => "---"), ...block.rows].map((row) => `| ${row.map(cell).join(" | ")} |`).join("\n")
    : `${{ title: "# ", h1: "## ", h2: "### ", p: "" }[block.kind]}${block.text}`).join("\n\n") + "\n";
}
