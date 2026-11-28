const tabsContainer = document.getElementById('tabs');
const tableHead = document.getElementById('tableHead');
const tableBody = document.getElementById('tableBody');
const statusMessage = document.getElementById('statusMessage');
const searchInput = document.getElementById('searchInput');

let sheetsData = {};
let currentRows = [];
let currentHeaders = [];

async function unzipXlsx(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;

  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }

  if (eocd === -1) throw new Error('Invalid XLSX archive');

  const totalEntries = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = {};
  const decoder = new TextDecoder();

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;

    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLen));

    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = bytes.slice(dataStart, dataStart + compSize);

    if (name.endsWith('.xml') || name.endsWith('.rels')) {
      if (method === 0) {
        files[name] = decoder.decode(compData);
      } else if (method === 8) {
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([compData]).stream().pipeThrough(ds);
        files[name] = await new Response(stream).text();
      }
    }

    offset += 46 + nameLen + extraLen + commentLen;
  }

  return files;
}

function colToIndex(ref) {
  const letters = ref.replace(/[0-9]/g, '');
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function parseWorkbook(files) {
  const parser = new DOMParser();
  const sharedStrings = [];

  if (files['xl/sharedStrings.xml']) {
    const ssDoc = parser.parseFromString(files['xl/sharedStrings.xml'], 'application/xml');
    ssDoc.querySelectorAll('si').forEach(si => {
      const text = Array.from(si.querySelectorAll('t')).map(t => t.textContent).join('');
      sharedStrings.push(text);
    });
  }

  const relsMap = {};
  if (files['xl/_rels/workbook.xml.rels']) {
    const relsDoc = parser.parseFromString(files['xl/_rels/workbook.xml.rels'], 'application/xml');
    relsDoc.querySelectorAll('Relationship').forEach(rel => {
      let target = rel.getAttribute('Target').replace(/^\//, '');
      if (!target.startsWith('xl/')) target = 'xl/' + target;
      relsMap[rel.getAttribute('Id')] = target;
    });
  }

  const wbDoc = parser.parseFromString(files['xl/workbook.xml'], 'application/xml');
  const result = {};

  wbDoc.querySelectorAll('sheet').forEach(sheetEl => {
    const name = sheetEl.getAttribute('name');
    const rId = sheetEl.getAttribute('r:id') || sheetEl.getAttributeNS('http://openxmlformats.org', 'id');
    const path = relsMap[rId];
    if (!path || !files[path]) return;

    const sheetDoc = parser.parseFromString(files[path], 'application/xml');
    const matrix = [];

    sheetDoc.querySelectorAll('row').forEach(rowEl => {
      const rowArr = [];
      rowEl.querySelectorAll('c').forEach(cEl => {
        const ref = cEl.getAttribute('r') || 'A1';
        const colIdx = colToIndex(ref);
        const type = cEl.getAttribute('t');
        let val = '';

        if (type === 's') {
          const v = cEl.querySelector('v');
          val = v ? (sharedStrings[Number(v.textContent)] || '') : '';
        } else if (type === 'inlineStr') {
          val = Array.from(cEl.querySelectorAll('t')).map(t => t.textContent).join('');
        } else {
          const v = cEl.querySelector('v');
          val = v ? v.textContent : '';
        }

        rowArr[colIdx] = val;
      });
      matrix.push(rowArr);
    });

    if (matrix.length > 0) {
      const headers = matrix[0].map(h => String(h || '').trim());
      const rows = matrix.slice(1).map(r => {
        const obj = {};
        headers.forEach((h, idx) => {
          if (h) obj[h] = r[idx] !== undefined ? String(r[idx]) : '';
        });
        return obj;
      });
      result[name] = { headers: headers.filter(Boolean), rows };
    } else {
      result[name] = { headers: [], rows: [] };
    }
  });

  return result;
}

async function loadExcel(fileName) {
  statusMessage.style.display = 'block';
  statusMessage.textContent = `Loading ${fileName}...`;

  try {
    const response = await fetch(`./${fileName}?v=${Date.now()}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${fileName} not found)`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const files = await unzipXlsx(arrayBuffer);
    sheetsData = parseWorkbook(files);

    const sheetNames = Object.keys(sheetsData);
    if (sheetNames.length === 0) {
      statusMessage.textContent = 'Excel file has no sheets.';
      return;
    }

    renderTabs(sheetNames);
    loadSheet(sheetNames[0]);
  } catch (err) {
    statusMessage.textContent = `Error: ${err.message}`;
  }
}

function renderTabs(sheetNames) {
  tabsContainer.innerHTML = sheetNames.map((name, index) =>
    `<button class="tab-btn ${index === 0 ? 'active' : ''}" data-sheet="${name}">${name}</button>`
  ).join('');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      searchInput.value = '';
      loadSheet(btn.dataset.sheet);
    });
  });
}

function mergeMultiRowRecords(rawData, headers) {
  const firstCol = headers[0];
  const merged = [];
  let current = null;

  rawData.forEach(row => {
    const hasId = String(row[firstCol] || '').trim() !== '';
    if (hasId || !current) {
      current = {};
      headers.forEach(h => {
        current[h] = String(row[h] || '').trim();
      });
      merged.push(current);
    } else {
      headers.forEach(h => {
        const val = String(row[h] || '').trim();
        if (val !== '') {
          current[h] = current[h] ? `${current[h]}\n${val}` : val;
        }
      });
    }
  });

  return merged;
}

function loadSheet(sheetName) {
  tableHead.innerHTML = '';
  tableBody.innerHTML = '';

  const sheet = sheetsData[sheetName];
  if (!sheet || sheet.rows.length === 0) {
    statusMessage.style.display = 'block';
    statusMessage.textContent = `Sheet "${sheetName}" is empty.`;
    return;
  }

  statusMessage.style.display = 'none';
  currentHeaders = sheet.headers;
  currentRows = mergeMultiRowRecords(sheet.rows, currentHeaders);
  renderTable(currentHeaders, currentRows);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatCell(text) {
  if (text === null || text === undefined) return '';
  const clean = String(text).trim();
  const lower = clean.toLowerCase();

  const badges = {
    'pass': 'badge-pass',
    'passed': 'badge-pass',
    'fail': 'badge-fail',
    'failed': 'badge-fail',
    'high': 'badge-high',
    'critical': 'badge-fail',
    'medium': 'badge-medium',
    'low': 'badge-low'
  };

  if (badges[lower]) {
    return `<span class="badge ${badges[lower]}">${escapeHtml(clean)}</span>`;
  }

  const lines = clean.split('\n').map(l => l.trim()).filter(Boolean);
  const isNumberedList = lines.length > 1 && lines.some(l => /^\d+[\.\)]\s+/.test(l));

  if (isNumberedList) {
    const itemsHtml = lines.map(line => {
      const match = line.match(/^(\d+[\.\)])\s+(.*)$/);
      if (match) {
        return `<div class="step-item"><span class="step-num">${escapeHtml(match[1])}</span><span class="step-text">${escapeHtml(match[2])}</span></div>`;
      }
      return `<div class="step-item"><span class="step-text">${escapeHtml(line)}</span></div>`;
    }).join('');
    return `<div class="step-list">${itemsHtml}</div>`;
  }

  return escapeHtml(clean);
}

function renderTable(headers, rows) {
  tableHead.innerHTML = `<tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;

  if (rows.length === 0) {
    tableBody.innerHTML = `<tr><td colspan="${headers.length}" style="text-align:center; color:#6b7280;">No matching records found</td></tr>`;
    return;
  }

  tableBody.innerHTML = rows.map(row => {
    const cells = headers.map(header => `<td>${formatCell(row[header])}</td>`).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
}

searchInput.addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase().trim();
  const filtered = currentRows.filter(row =>
    currentHeaders.some(header =>
      String(row[header] || '').toLowerCase().includes(query)
    )
  );
  renderTable(currentHeaders, filtered);
});

loadExcel('documentation.xlsx');