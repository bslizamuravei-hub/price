(() => {
  'use strict';

  const U = window.RegisterUtils;
  const api = window.appAPI || null;
  const initialData = window.__REGISTER_INITIAL_DATA__ || { version: 1, records: [] };
  const $ = (id) => document.getElementById(id);
  let state = clone(initialData);
  let buildInfo = { number: 'dev', version: '' };
  let activeTab = 'debt';
  let editingId = null;
  let paymentId = null;
  let toastTimer = null;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeRecord(record) {
    return {
      ...record,
      shipmentDate: record.shipmentDate || '',
      paymentDays: record.paymentDays == null ? '' : record.paymentDays,
      dueDate: record.dueDate || '',
      note: record.note || '',
      paidAmount: U.asNumber(record.paidAmount),
      payments: Array.isArray(record.payments) ? record.payments : []
    };
  }

  function normalizeState(value) {
    const source = value && Array.isArray(value.records) ? value : initialData;
    return {
      ...source,
      records: source.records.map(normalizeRecord)
    };
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function formatDate(value) {
    if (!U.dateValue(value)) return '—';
    const [year, month, day] = value.split('-');
    return `${day}.${month}.${year}`;
  }

  function plural(count, one, few, many) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function showToast(message, isError = false) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.toggle('error', isError);
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 4500);
  }

  async function persist() {
    if (api) {
      await api.saveState(state);
      return;
    }
    try {
      localStorage.setItem('debt-register-state', JSON.stringify(state));
    } catch (_) {
      showToast('Браузер не разрешил локальное сохранение. Откройте установленное приложение.', true);
    }
  }

  function findRecord(id) {
    return state.records.find((record) => String(record.id) === String(id));
  }

  function recordsForTab() {
    if (activeTab === 'debt') return state.records.filter(U.isDebt);
    if (activeTab === 'advances') return state.records.filter(U.isAdvance);
    return state.records;
  }

  function displayAmount(record) {
    return U.isDebt(record) ? U.remainingDebt(record) : Math.max(0, U.asNumber(record.endingCredit));
  }

  function visibleRecords() {
    const query = $('searchInput').value.trim().toLocaleLowerCase('ru');
    const status = $('statusFilter').value;
    const sort = $('sortSelect').value;
    let records = recordsForTab().filter((record) => {
      if (query) {
        const haystack = `${record.name} ${record.account} ${record.note || ''}`.toLocaleLowerCase('ru');
        if (!haystack.includes(query)) return false;
      }
      return status === 'all' || U.getStatus(record) === status;
    });
    records = records.slice();
    if (sort === 'name') {
      records.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    } else if (sort === 'amount') {
      records.sort((a, b) => displayAmount(b) - displayAmount(a) || a.name.localeCompare(b.name, 'ru'));
    } else {
      records.sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return displayAmount(b) - displayAmount(a);
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate) || displayAmount(b) - displayAmount(a);
      });
    }
    return records;
  }

  function rowTemplate(record) {
    const status = U.getStatus(record);
    const debt = U.isDebt(record);
    const amount = displayAmount(record);
    const canPay = debt && U.remainingDebt(record) > 0;
    const id = escapeHtml(record.id);
    const name = escapeHtml(record.name);
    const account = escapeHtml(record.account);
    const sourceRow = escapeHtml(record.sourceRow || '—');
    const days = record.paymentDays === '' || record.paymentDays == null ? '—' : escapeHtml(record.paymentDays);
    return `<tr data-id="${id}" tabindex="0">
      <td class="counterparty"><span class="counterparty-name" title="${name}">${name}</span><span class="counterparty-meta">${account} · строка ${sourceRow}</span></td>
      <td class="number-cell"><span class="amount ${debt ? 'amount-debt' : 'amount-credit'}">${U.formatAmount(amount)}</span></td>
      <td class="date-cell">${record.shipmentDate ? formatDate(record.shipmentDate) : '<span class="muted-dash">—</span>'}</td>
      <td class="number-cell">${days === '—' ? '<span class="muted-dash">—</span>' : days}</td>
      <td class="date-cell">${record.dueDate ? formatDate(record.dueDate) : '<span class="muted-dash">—</span>'}</td>
      <td><span class="status-badge status-${status}">${U.STATUS_LABELS[status] || status}</span></td>
      <td class="actions-cell"><button type="button" class="row-action" data-action="edit">Срок</button>${canPay ? '<button type="button" class="row-action" data-action="payment">Платеж</button>' : ''}</td>
    </tr>`;
  }

  function renderTable() {
    const records = visibleRecords();
    $('recordsBody').innerHTML = records.map(rowTemplate).join('');
    $('resultCount').textContent = `${records.length} ${plural(records.length, 'запись', 'записи', 'записей')}`;
    $('emptyState').hidden = records.length > 0;
  }

  function renderSummary() {
    const summary = U.summarize(state.records);
    $('debtTotal').textContent = U.formatAmount(summary.debtTotal);
    $('debtCount').textContent = `${summary.debtCount} ${plural(summary.debtCount, 'контрагент', 'контрагента', 'контрагентов')}`;
    $('overdueTotal').textContent = U.formatAmount(summary.overdueTotal);
    $('overdueCount').textContent = `${summary.overdueCount} ${plural(summary.overdueCount, 'запись', 'записи', 'записей')}`;
    $('dueSoonTotal').textContent = U.formatAmount(summary.dueSoonTotal);
    $('dueSoonCount').textContent = `${summary.dueSoonCount} ${plural(summary.dueSoonCount, 'запись', 'записи', 'записей')}`;
    $('noDueDateCount').textContent = String(summary.noDueDateCount);
    $('advanceTotal').textContent = U.formatAmount(summary.advanceTotal);
    $('netTotal').textContent = U.formatAmount(summary.netTotal);
    $('debtTabCount').textContent = String(summary.debtCount);
    $('advanceTabCount').textContent = String(summary.advanceCount);
    $('allTabCount').textContent = String(state.records.length);
  }

  function renderMetadata() {
    $('sourceCaption').textContent = state.organization || `Данные из ${state.source || 'Excel'}`;
    $('periodLabel').textContent = state.period || 'Период не указан';
    $('sourceName').textContent = state.source || '—';
    const label = buildInfo.number && buildInfo.number !== 'dev' ? `Сборка #${buildInfo.number}` : 'Сборка dev';
    $('buildBadge').textContent = label;
    $('footerBuild').textContent = label;
  }

  function renderAll() {
    renderMetadata();
    renderSummary();
    renderTable();
  }

  function openEditor(id) {
    const record = findRecord(id);
    if (!record) return;
    editingId = record.id;
    $('editorTitle').textContent = record.name;
    $('editorSource').textContent = `${record.account} · строка ${record.sourceRow || '—'} · ${state.source || 'Excel'}`;
    $('editorDebt').textContent = U.formatAmount(record.endingDebit);
    $('editorCredit').textContent = U.formatAmount(record.endingCredit);
    $('editorPaid').textContent = U.formatAmount(record.paidAmount);
    $('shipmentDate').value = record.shipmentDate || '';
    $('paymentDays').value = record.paymentDays == null ? '' : record.paymentDays;
    $('dueDate').value = record.dueDate || '';
    $('recordNote').value = record.note || '';
    $('editorError').textContent = '';
    const dialog = $('editorDialog');
    if (!dialog.open) dialog.showModal();
  }

  function calculateDueDate(showError = true) {
    const shipment = $('shipmentDate').value;
    const days = $('paymentDays').value;
    if (!shipment || days === '') {
      if (showError) $('editorError').textContent = 'Укажите дату отгрузки и срок оплаты в днях.';
      return false;
    }
    const number = Number(days);
    if (!Number.isInteger(number) || number < 0) {
      if (showError) $('editorError').textContent = 'Срок оплаты должен быть целым неотрицательным числом.';
      return false;
    }
    const calculated = U.addDays(shipment, number);
    if (!calculated) {
      if (showError) $('editorError').textContent = 'Проверьте дату отгрузки.';
      return false;
    }
    $('dueDate').value = calculated;
    $('editorError').textContent = '';
    return true;
  }

  async function saveEditor(event) {
    event.preventDefault();
    const record = findRecord(editingId);
    if (!record) return;
    const days = $('paymentDays').value;
    if (days !== '' && (!Number.isInteger(Number(days)) || Number(days) < 0)) {
      $('editorError').textContent = 'Срок оплаты должен быть целым неотрицательным числом.';
      return;
    }
    if (!$('dueDate').value && $('shipmentDate').value && days !== '' && !calculateDueDate(false)) {
      $('editorError').textContent = 'Проверьте дату отгрузки и срок оплаты.';
      return;
    }
    record.shipmentDate = $('shipmentDate').value;
    record.paymentDays = days === '' ? '' : Number(days);
    record.dueDate = $('dueDate').value;
    record.note = $('recordNote').value.trim();
    try {
      await persist();
      $('editorDialog').close();
      renderAll();
      showToast('Условия оплаты сохранены');
    } catch (error) {
      $('editorError').textContent = error.message || 'Не удалось сохранить изменения';
    }
  }

  function openPayment(id) {
    const record = findRecord(id);
    if (!record || !U.isDebt(record)) return;
    const remaining = U.remainingDebt(record);
    if (remaining <= 0) {
      showToast('Задолженность уже погашена');
      return;
    }
    paymentId = record.id;
    $('paymentCounterparty').textContent = `${record.name} · ${record.account}`;
    $('paymentRemaining').textContent = U.formatAmount(remaining);
    $('paymentAmount').value = remaining.toFixed(2);
    $('paymentDate').value = U.todayISO();
    $('paymentError').textContent = '';
    const dialog = $('paymentDialog');
    if (!dialog.open) dialog.showModal();
  }

  async function savePayment(event) {
    event.preventDefault();
    const record = findRecord(paymentId);
    if (!record) return;
    const amount = U.round2(Number($('paymentAmount').value));
    const remaining = U.remainingDebt(record);
    const date = $('paymentDate').value;
    if (!Number.isFinite(amount) || amount <= 0) {
      $('paymentError').textContent = 'Введите сумму платежа больше нуля.';
      return;
    }
    if (amount > remaining) {
      $('paymentError').textContent = `Сумма не может превышать остаток ${U.formatAmount(remaining)}.`;
      return;
    }
    if (!U.dateValue(date)) {
      $('paymentError').textContent = 'Укажите дату платежа.';
      return;
    }
    record.paidAmount = U.round2(U.asNumber(record.paidAmount) + amount);
    record.payments.push({ amount, date });
    try {
      await persist();
      $('paymentDialog').close();
      renderAll();
      showToast(`Платеж ${U.formatAmount(amount)} учтен`);
    } catch (error) {
      $('paymentError').textContent = error.message || 'Не удалось сохранить платеж';
    }
  }

  function mergeImportedSettings(previous, imported) {
    const oldById = new Map(previous.records.map((record) => [String(record.id), record]));
    const oldByName = new Map(previous.records.map((record) => [`${record.account}|${record.name}`, record]));
    imported.records = imported.records.map((record) => {
      const old = oldById.get(String(record.id)) || oldByName.get(`${record.account}|${record.name}`);
      if (!old) return record;
      return {
        ...record,
        shipmentDate: old.shipmentDate || '',
        paymentDays: old.paymentDays == null ? '' : old.paymentDays,
        dueDate: old.dueDate || '',
        note: old.note || '',
        paidAmount: old.paidAmount || 0,
        payments: Array.isArray(old.payments) ? old.payments : []
      };
    });
    return imported;
  }

  async function importExcel() {
    if (!api) {
      showToast('Импорт Excel доступен в установленном Windows-приложении.', true);
      return;
    }
    const button = $('importButton');
    button.disabled = true;
    try {
      const result = await api.importExcel();
      if (result.cancelled) return;
      const imported = normalizeState(result.data);
      state = normalizeState(mergeImportedSettings(state, imported));
      await persist();
      renderAll();
      showToast(`Импортировано ${state.records.length} записей из ${state.source}`);
    } catch (error) {
      showToast(error.message || 'Не удалось импортировать Excel', true);
    } finally {
      button.disabled = false;
    }
  }

  function csvCell(value) {
    const text = String(value == null ? '' : value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  async function exportCsv() {
    const records = visibleRecords();
    if (!records.length) {
      showToast('Нет записей для экспорта', true);
      return;
    }
    const headers = ['Контрагент', 'Счет', 'Сальдо нач. Д', 'Сальдо нач. К', 'Оборот Д', 'Оборот К', 'Остаток Д', 'Остаток К', 'Текущий остаток', 'Дата отгрузки', 'Срок, дней', 'Дата оплаты', 'Статус', 'Примечание'];
    const lines = [headers, ...records.map((record) => [
      record.name, record.account, record.openingDebit, record.openingCredit,
      record.turnoverDebit, record.turnoverCredit, record.endingDebit, record.endingCredit,
      displayAmount(record), record.shipmentDate, record.paymentDays, record.dueDate,
      U.STATUS_LABELS[U.getStatus(record)] || U.getStatus(record), record.note
    ])];
    const content = '\ufeff' + lines.map((line) => line.map(csvCell).join(';')).join('\r\n');
    try {
      if (api) {
        const result = await api.exportCsv(content);
        if (!result.cancelled) showToast('CSV-файл сохранен');
      } else {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'reestr-zadolzhennosti.csv';
        link.click();
        URL.revokeObjectURL(url);
        showToast('CSV-файл сформирован');
      }
    } catch (error) {
      showToast(error.message || 'Не удалось экспортировать CSV', true);
    }
  }

  async function resetChanges() {
    if (!window.confirm('Сбросить все внесенные сроки и платежи и вернуть данные из Excel?')) return;
    try {
      if (api) {
        state = normalizeState(await api.resetState());
      } else {
        localStorage.removeItem('debt-register-state');
        state = normalizeState(clone(initialData));
      }
      renderAll();
      showToast('Исходные данные Excel восстановлены');
    } catch (error) {
      showToast(error.message || 'Не удалось сбросить изменения', true);
    }
  }

  function bindEvents() {
    document.querySelectorAll('.tab').forEach((button) => {
      button.addEventListener('click', () => {
        activeTab = button.dataset.tab;
        document.querySelectorAll('.tab').forEach((tab) => {
          const selected = tab === button;
          tab.classList.toggle('active', selected);
          tab.setAttribute('aria-selected', String(selected));
        });
        renderTable();
      });
    });
    ['searchInput', 'statusFilter', 'sortSelect'].forEach((id) => {
      $(id).addEventListener(id === 'searchInput' ? 'input' : 'change', renderTable);
    });
    $('recordsBody').addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-id]');
      if (!row) return;
      const action = event.target.closest('[data-action]');
      if (action && action.dataset.action === 'payment') openPayment(row.dataset.id);
      else openEditor(row.dataset.id);
    });
    $('recordsBody').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !event.target.matches('tr[data-id]')) return;
      openEditor(event.target.dataset.id);
    });
    $('editorForm').addEventListener('submit', saveEditor);
    $('paymentForm').addEventListener('submit', savePayment);
    $('calculateDueButton').addEventListener('click', () => calculateDueDate(true));
    ['shipmentDate', 'paymentDays'].forEach((id) => {
      $(id).addEventListener('change', () => {
        if ($('shipmentDate').value && $('paymentDays').value !== '') calculateDueDate(false);
      });
    });
    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => $(button.dataset.close).close());
    });
    ['editorDialog', 'paymentDialog'].forEach((id) => {
      $(id).addEventListener('click', (event) => {
        if (event.target === $(id)) $(id).close();
      });
    });
    $('importButton').addEventListener('click', importExcel);
    $('exportButton').addEventListener('click', exportCsv);
    $('resetButton').addEventListener('click', resetChanges);
  }

  async function load() {
    bindEvents();
    try {
      if (api) {
        const [loadedState, loadedBuildInfo] = await Promise.all([api.loadState(), api.getBuildInfo()]);
        state = normalizeState(loadedState);
        buildInfo = loadedBuildInfo || buildInfo;
      } else {
        try {
          const saved = localStorage.getItem('debt-register-state');
          if (saved) state = normalizeState(JSON.parse(saved));
        } catch (_) {
          state = normalizeState(clone(initialData));
        }
      }
    } catch (error) {
      state = normalizeState(clone(initialData));
      showToast(`Не удалось загрузить сохраненные данные: ${error.message}`, true);
    }
    renderAll();
  }

  load();
})();
