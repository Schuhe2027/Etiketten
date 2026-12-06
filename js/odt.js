// Modul: ODT-Aufbau (Layout, XML)
        // ==========================================
        // ODT-EXPORT (pixelgenau nach PDF-Vorlage: 4 x 10 Etiketten, A4)
        // ==========================================
        // Maße in pt, aus der Vorlage "Leiser.pdf" vermessen:
        //  - Raster: 4 Spalten x 10 Zeilen, Zellraster 138 pt x 72 pt (48,68 x 25,40 mm)
        //  - Rand links 20,24 pt, oben 62 pt
        //  - Zeile 1: 8 pt Arial regular, grau (#4F4F4F)
        //  - Zeile 2: 11 pt Arial bold, fast schwarz (#171717)
        //  - Zeile 3: 9 pt Arial regular, fast schwarz (#171717)
        const ODT_LAYOUT = {
            pageW: 595.28, pageH: 841.89,
            marginTop: 62, marginLeft: 20.24, marginBottom: 20,
            cols: 4, rows: 10, colW: 138, rowH: 72,
            // Textposition innerhalb der Zelle (linke Einrückung je Zeile)
            indentHdr: 22.0, indentSty: 21.4, indentCol: 21.4,
            // feste Zeilenhöhen -> bestimmen die Grundlinien (11,52 / 25,44 / 36,24 pt von Zellenoberkante)
            lhHdr: 13.94, lhSty: 14.31, lhCol: 10.02,
            sizeHdr: 8, sizeSty: 11, sizeCol: 9,
            colorHdr: '#4F4F4F', colorTxt: '#171717'
        };

        function escapeXml(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&apos;');
        }

        // Mehrfache Leerzeichen bleiben in ODF nur mit <text:s/> erhalten
        function odtText(str) {
            return escapeXml(str).replace(/ {2,}/g, m => ' <text:s text:c="' + (m.length - 1) + '"/>');
        }

        function buildOdtContentXml(orderedItems) {
            const L = ODT_LAYOUT;
            const perPage = L.cols * L.rows;
            // orderedItems enthält vorn null-Platzhalter (leere Etiketten bis zur Startposition)
            const totalCells = Math.max(perPage, Math.ceil(orderedItems.length / perPage) * perPage);
            const tableW = L.cols * L.colW;

            let rowsXml = '';
            for (let r = 0; r < totalCells / L.cols; r++) {
                let cellsXml = '';
                for (let c = 0; c < L.cols; c++) {
                    const item = orderedItems[r * L.cols + c];
                    const styleTxt = item ? odtText(ensureStyleSpacing(item.style)) : '';
                    const colorTxt = item ? escapeXml((item.color || '').trim()) : '';
                    const vkTxt = item ? getItemPrice(item) : null;
                    cellsXml += '<table:table-cell table:style-name="LabelCell" office:value-type="string">'
                        + (item ? '<text:p text:style-name="LblHdr">INGO KLÜPPELBERG</text:p>' : '<text:p text:style-name="LblHdr"/>')
                        + (styleTxt ? `<text:p text:style-name="LblSty">${styleTxt}</text:p>` : '<text:p text:style-name="LblSty"/>')
                        + (colorTxt ? `<text:p text:style-name="LblCol">${colorTxt}</text:p>` : '<text:p text:style-name="LblCol"/>')
                        + (vkTxt ? '<text:p text:style-name="LblGap"/><text:p text:style-name="LblGap"/>'
                            + `<text:p text:style-name="LblVk"><text:span text:style-name="LblVkSmall">empf. </text:span>VK: ${escapeXml(vkTxt)} €</text:p>` : '')
                        + '</table:table-cell>';
                }
                rowsXml += `<table:table-row table:style-name="LabelRow">${cellsXml}</table:table-row>`;
            }

            const para = (name, indent, lh, size, bold, color) => `
        <style:style style:name="${name}" style:family="paragraph" style:parent-style-name="Standard">
            <style:paragraph-properties fo:margin-top="0pt" fo:margin-bottom="0pt" fo:margin-left="${indent}pt" fo:margin-right="0pt" fo:text-indent="0pt" fo:line-height="${lh}pt" fo:orphans="1" fo:widows="1" fo:keep-together="auto" style:snap-to-layout-grid="false" fo:text-align="start"/>
            <style:text-properties style:font-name="Arial" fo:font-family="Arial" style:font-family-generic="swiss" fo:font-size="${size}pt" fo:font-weight="${bold ? 'bold' : 'normal'}" fo:font-style="normal" fo:color="${color}" fo:letter-spacing="normal" fo:language="zxx" fo:country="none" fo:hyphenate="false" style:text-underline-style="none" style:text-line-through-style="none"/>
        </style:style>`;

            return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
    xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
    xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
    xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
    xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
    xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
    xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
    office:version="1.2">
    <office:font-face-decls>
        <style:font-face style:name="Arial" svg:font-family="Arial" style:font-family-generic="swiss" style:font-pitch="variable"/>
    </office:font-face-decls>
    <office:automatic-styles>
        <style:style style:name="LabelTable" style:family="table">
            <style:table-properties style:width="${tableW}pt" table:align="left" fo:margin-left="0pt" fo:margin-right="0pt" fo:margin-top="0pt" fo:margin-bottom="0pt" style:may-break-between-rows="true" fo:break-before="auto"/>
        </style:style>
        <style:style style:name="LabelCol" style:family="table-column">
            <style:table-column-properties style:column-width="${L.colW}pt"/>
        </style:style>
        <style:style style:name="LabelRow" style:family="table-row">
            <style:table-row-properties style:row-height="${L.rowH}pt" style:use-optimal-row-height="false" fo:keep-together="always"/>
        </style:style>
        <style:style style:name="LabelCell" style:family="table-cell">
            <style:table-cell-properties fo:padding="0pt" fo:border="none" style:vertical-align="top" style:writing-mode="lr-tb"/>
        </style:style>${para('LblHdr', L.indentHdr, L.lhHdr, L.sizeHdr, false, L.colorHdr)}${para('LblSty', L.indentSty, L.lhSty, L.sizeSty, true, L.colorTxt)}${para('LblCol', L.indentCol, L.lhCol, L.sizeCol, false, L.colorTxt)}${para('LblGap', L.indentCol, L.lhCol, L.sizeCol, false, L.colorTxt)}${para('LblVk', L.indentCol, L.lhCol, L.sizeCol, false, L.colorTxt)}
        <style:style style:name="LblVkSmall" style:family="text">
            <style:text-properties fo:font-size="6pt"/>
        </style:style>
        <style:style style:name="EndPara" style:family="paragraph" style:parent-style-name="Standard">
            <style:paragraph-properties fo:margin-top="0pt" fo:margin-bottom="0pt" fo:line-height="1pt"/>
            <style:text-properties fo:font-size="1pt"/>
        </style:style>
    </office:automatic-styles>
    <office:body>
        <office:text>
            <table:table table:name="Etiketten" table:style-name="LabelTable">
                <table:table-column table:style-name="LabelCol" table:number-columns-repeated="${L.cols}"/>
                ${rowsXml}
            </table:table>
            <text:p text:style-name="EndPara"/>
        </office:text>
    </office:body>
</office:document-content>`;
        }

        function buildOdtStylesXml() {
            const L = ODT_LAYOUT;
            const marginRight = Math.max(0, +(L.pageW - L.marginLeft - L.cols * L.colW).toFixed(2));
            return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles
    xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
    xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
    xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
    xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
    office:version="1.2">
    <office:font-face-decls>
        <style:font-face style:name="Arial" svg:font-family="Arial" style:font-family-generic="swiss" style:font-pitch="variable"/>
    </office:font-face-decls>
    <office:styles>
        <style:default-style style:family="paragraph">
            <style:paragraph-properties fo:orphans="1" fo:widows="1" style:writing-mode="lr-tb"/>
            <style:text-properties style:font-name="Arial" fo:font-size="10pt" fo:language="zxx" fo:country="none"/>
        </style:default-style>
        <style:style style:name="Standard" style:family="paragraph" style:class="text">
            <style:paragraph-properties fo:margin-top="0pt" fo:margin-bottom="0pt"/>
            <style:text-properties style:font-name="Arial" fo:font-family="Arial" fo:font-size="10pt"/>
        </style:style>
    </office:styles>
    <office:automatic-styles>
        <style:page-layout style:name="pm1">
            <style:page-layout-properties fo:page-width="${L.pageW}pt" fo:page-height="${L.pageH}pt" style:print-orientation="portrait" fo:margin-top="${L.marginTop}pt" fo:margin-bottom="${L.marginBottom}pt" fo:margin-left="${L.marginLeft}pt" fo:margin-right="${marginRight}pt"/>
        </style:page-layout>
    </office:automatic-styles>
    <office:master-styles>
        <style:master-page style:name="Standard" style:page-layout-name="pm1"/>
    </office:master-styles>
</office:document-styles>`;
        }

        function buildOdtManifestXml() {
            return `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
    <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
    <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
    <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;
        }
