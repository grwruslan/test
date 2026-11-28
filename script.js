const tableHead = document.getElementById('tableHead');
const tableBody = document.getElementById('tableBody');
const statusMessage = document.getElementById('statusMessage');
const searchInput = document.getElementById('searchInput');
const tabButtons = document.querySelectorAll('.tab-btn');

let currentRows = [];
let currentHeaders = [];

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      row.push(cell);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    if (row.some(c => c.trim() !== '')) rows.push(row);
  }

  if (rows.length === 0) return { headers: [], data: [] };

  const headers = rows[0].map(h => h.replace(/^\uFEFF/, '').trim());
  const data = rows.slice(1).map(r => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] || '';
    });
    return obj;
  });

  return { headers, data };
}

async function loadCSV(fileName) {
  tableHead.innerHTML = '';
  tableBody.innerHTML = '';
  statusMessage.style.display = 'block';
  statusMessage.textContent = `Loading ${fileName}...`;

  try {
    const response = await fetch(`./${fileName}?v=${Date.now()}`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${fileName} not found)`);
    }
    const text = await response.text();
    const parsed = parseCSV(text);

    if (parsed.data.length === 0) {
      statusMessage.textContent = `File "${fileName}" is empty.`;
      return;
    }

    statusMessage.style.display = 'none';
    currentHeaders = parsed.headers;
    currentRows = parsed.data;
    renderTable(currentHeaders, currentRows);
  } catch (err) {
    statusMessage.textContent = `Error: ${err.message}`;
  }
}

function formatCell(text) {
  if (!text) return '';
  const clean = text.trim();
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

tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    tabButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    searchInput.value = '';
    loadCSV(btn.dataset.file);
  });
});

searchInput.addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase().trim();
  const filtered = currentRows.filter(row =>
    currentHeaders.some(header =>
      String(row[header] || '').toLowerCase().includes(query)
    )
  );
  renderTable(currentHeaders, filtered);
});

loadCSV('test_cases.csv');