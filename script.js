const tabsContainer = document.getElementById('tabs');
const tableHead = document.getElementById('tableHead');
const tableBody = document.getElementById('tableBody');
const statusMessage = document.getElementById('statusMessage');
const searchInput = document.getElementById('searchInput');

let workbook = null;
let currentRows = [];
let currentHeaders = [];

function ensureXLSXLoaded() {
  if (typeof window.XLSX !== 'undefined') {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load XLSX library from CDN'));
    document.head.appendChild(script);
  });
}

async function loadExcel(fileName) {
  statusMessage.style.display = 'block';
  statusMessage.textContent = `Loading ${fileName}...`;

  try {
    await ensureXLSXLoaded();
    const response = await fetch(`./${fileName}?v=${Date.now()}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${fileName} not found)`);
    }
    const arrayBuffer = await response.arrayBuffer();
    workbook = window.XLSX.read(arrayBuffer, { type: 'array' });

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      statusMessage.textContent = 'Excel file has no sheets.';
      return;
    }

    renderTabs(workbook.SheetNames);
    loadSheet(workbook.SheetNames[0]);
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

  const sheet = workbook.Sheets[sheetName];
  const rawData = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });

  if (!rawData || rawData.length === 0) {
    statusMessage.style.display = 'block';
    statusMessage.textContent = `Sheet "${sheetName}" is empty.`;
    return;
  }

  statusMessage.style.display = 'none';
  currentHeaders = Object.keys(rawData[0]);
  currentRows = mergeMultiRowRecords(rawData, currentHeaders);
  renderTable(currentHeaders, currentRows);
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
    return `<span class="badge ${badges[lower]}">${clean}</span>`;
  }

  const div = document.createElement('div');
  div.textContent = clean;
  return div.innerHTML;
}

function renderTable(headers, rows) {
  tableHead.innerHTML = `<tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;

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