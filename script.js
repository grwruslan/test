const tableHead = document.getElementById('tableHead');
const tableBody = document.getElementById('tableBody');
const statusMessage = document.getElementById('statusMessage');
const searchInput = document.getElementById('searchInput');
const tabButtons = document.querySelectorAll('.tab-btn');

let currentRows = [];
let currentHeaders = [];

function loadCSV(fileName) {
  tableHead.innerHTML = '';
  tableBody.innerHTML = '';
  statusMessage.style.display = 'block';
  statusMessage.textContent = `Loading ${fileName}...`;

  Papa.parse(`./${fileName}?v=${Date.now()}`, {
    download: true,
    header: true,
    skipEmptyLines: true,
    complete: function(results) {
      if (!results.data || results.data.length === 0) {
        statusMessage.textContent = `File "${fileName}" is empty or not created yet.`;
        return;
      }
      statusMessage.style.display = 'none';
      currentHeaders = results.meta.fields || Object.keys(results.data);
      currentRows = results.data;
      renderTable(currentHeaders, currentRows);
    },
    error: function() {
      statusMessage.textContent = `File "${fileName}" not found in the repository.`;
    }
  });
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