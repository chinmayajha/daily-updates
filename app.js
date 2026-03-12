import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  signOut,
  setPersistence,
  browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  getDocs,
  startAfter,
  enableIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';

const PAGE_SIZE = 12;
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

enableIndexedDbPersistence(db).catch(() => {
  console.warn('Offline persistence unavailable in this browser context.');
});

const els = {
  authView: document.getElementById('auth-view'),
  appView: document.getElementById('app-view'),
  authError: document.getElementById('auth-error'),
  signinBtn: document.getElementById('google-signin-btn'),
  logoutBtn: document.getElementById('logout-btn'),
  userEmail: document.getElementById('user-email'),
  newNoteBtn: document.getElementById('new-note-btn'),
  noteDialog: document.getElementById('note-dialog'),
  closeDialogBtn: document.getElementById('close-dialog-btn'),
  closeDumpBtn: document.getElementById('close-dump-btn'),
  saveNoteBtn: document.getElementById('save-note-btn'),
  deleteNoteBtn: document.getElementById('delete-note-btn'),
  noteType: document.getElementById('note-type'),
  noteTitle: document.getElementById('note-title'),
  noteContent: document.getElementById('note-content'),
  noteTags: document.getElementById('note-tags'),
  notePinned: document.getElementById('note-pinned'),
  todoFields: document.getElementById('todo-fields'),
  todoDueDate: document.getElementById('todo-due-date'),
  addChecklistItemBtn: document.getElementById('add-checklist-item-btn'),
  checklistItems: document.getElementById('checklist-items'),
  todoProgress: document.getElementById('todo-progress'),
  notesList: document.getElementById('notes-list'),
  template: document.getElementById('note-card-template'),
  searchInput: document.getElementById('search-input'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  loadMoreBtn: document.getElementById('load-more-btn'),
  dialogTitle: document.getElementById('dialog-title'),
  autosaveStatus: document.getElementById('autosave-status'),
  themeToggle: document.getElementById('theme-toggle'),
  dialogNormalMode: document.getElementById('dialog-normal-mode'),
  dialogDumpMode: document.getElementById('dialog-dump-mode'),
  dumpEditor: document.getElementById('dump-editor')
};

let currentUser = null;
let notes = [];
let pageCursor = null;
let hasMore = false;
let activeFilter = 'all';
let searchTerm = '';
let unsubscribeNotes = null;
let currentEditingNote = null;
let autosaveTimer = null;

setPersistence(auth, browserLocalPersistence).catch(console.error);

function debounce(fn, wait = 700) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

const debouncedSearch = debounce((value) => {
  searchTerm = value.trim().toLowerCase();
  renderNotes();
}, 250);

const autoSaveDraft = debounce(() => {
  autoSaveCurrentNote();
}, 900);

function noteCollectionRef(uid) {
  return collection(db, 'users', uid, 'notes');
}

function formatDate(ts) {
  if (!ts) return 'Just now';
  const date = ts.toDate ? ts.toDate() : new Date(ts);
  return date.toLocaleString();
}

function safeTags(input) {
  return input
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 10);
}

function getPayloadFromForm() {
  const type = els.noteType.value;
  const checklist = getChecklistFromUi();
  return {
    type,
    title: els.noteTitle.value.trim() || (type === 'dump' ? 'Brain Dump' : 'Untitled'),
    content: type === 'dump' ? els.dumpEditor.value.trim() : els.noteContent.value.trim(),
    tags: safeTags(els.noteTags.value),
    pinned: els.notePinned.checked,
    dueDate: type === 'todo' && els.todoDueDate.value ? els.todoDueDate.value : null,
    checklist: type === 'todo' ? checklist : []
  };
}

function isEmptyPayload(payload) {
  return !payload.title && !payload.content && payload.checklist.length === 0;
}

async function autoSaveCurrentNote() {
  if (!currentUser || !currentEditingNote) return;
  const payload = getPayloadFromForm();
  if (isEmptyPayload(payload)) return;

  try {
    if (!currentEditingNote.id) {
      const ref = await addDoc(noteCollectionRef(currentUser.uid), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      currentEditingNote.id = ref.id;
      els.deleteNoteBtn.classList.remove('hidden');
      setAutosaveStatus('Draft auto-saved');
      return;
    }

    await updateDoc(doc(db, 'users', currentUser.uid, 'notes', currentEditingNote.id), {
      ...payload,
      updatedAt: serverTimestamp()
    });
    setAutosaveStatus('Auto-saved');
  } catch (error) {
    console.error(error);
    setAutosaveStatus('Auto-save failed');
  }
}

function setAutosaveStatus(text) {
  els.autosaveStatus.textContent = text;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    els.autosaveStatus.textContent = '';
  }, 1800);
}

function openDialog(note = null, forceDumpMode = false) {
  currentEditingNote = note ? structuredClone(note) : { id: null };

  els.dialogTitle.textContent = note ? 'Edit Note' : 'New Note';
  els.noteType.value = note?.type || (forceDumpMode ? 'dump' : 'note');
  els.noteTitle.value = note?.title || '';
  els.noteContent.value = note?.content || '';
  els.noteTags.value = (note?.tags || []).join(', ');
  els.notePinned.checked = Boolean(note?.pinned);
  els.todoDueDate.value = note?.dueDate || '';
  renderChecklist(note?.checklist || []);
  toggleTypeFields();
  updateTodoProgress();

  els.deleteNoteBtn.classList.toggle('hidden', !note?.id);
  els.noteDialog.showModal();
  els.dumpEditor.value = note?.content || '';
  toggleDumpMode(forceDumpMode || els.noteType.value === 'dump');
}

function closeDialog() {
  els.noteDialog.close();
  currentEditingNote = null;
  setAutosaveStatus('');
}

function toggleDumpMode(enable) {
  els.dialogNormalMode.classList.toggle('hidden', enable);
  els.dialogDumpMode.classList.toggle('hidden', !enable);
}

function toggleTypeFields() {
  const type = els.noteType.value;
  els.todoFields.classList.toggle('hidden', type !== 'todo');
  if (type === 'dump') {
    toggleDumpMode(true);
    return;
  }
  toggleDumpMode(false);
}

function updateTodoProgress() {
  const items = getChecklistFromUi();
  const total = items.length;
  const done = items.filter((i) => i.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  els.todoProgress.textContent = `Progress: ${percent}%`;
}

function renderChecklist(items) {
  els.checklistItems.innerHTML = '';
  items.forEach((item) => appendChecklistItem(item.text, item.done));
}

function appendChecklistItem(text = '', done = false) {
  const row = document.createElement('div');
  row.className = 'check-item-row';
  row.innerHTML = `
    <label class="inline-row">
      <input type="checkbox" ${done ? 'checked' : ''} />
      <input type="text" value="${text.replace(/"/g, '&quot;')}" placeholder="Task item" />
    </label>
    <button type="button" class="danger-btn">Remove</button>
  `;
  const checkbox = row.querySelector('input[type="checkbox"]');
  const input = row.querySelector('input[type="text"]');
  const removeBtn = row.querySelector('button');

  checkbox.addEventListener('change', () => {
    updateTodoProgress();
    autoSaveDraft();
  });
  input.addEventListener('input', autoSaveDraft);
  removeBtn.addEventListener('click', () => {
    row.remove();
    updateTodoProgress();
    autoSaveDraft();
  });

  els.checklistItems.appendChild(row);
}

function getChecklistFromUi() {
  return Array.from(els.checklistItems.querySelectorAll('.check-item-row')).map((row) => ({
    id: crypto.randomUUID(),
    text: row.querySelector('input[type="text"]').value.trim(),
    done: row.querySelector('input[type="checkbox"]').checked
  })).filter((i) => i.text);
}

async function saveCurrentNote() {
  if (!currentUser) return;
  const payload = getPayloadFromForm();
  if (isEmptyPayload(payload)) {
    alert('Please add some content before saving.');
    return;
  }

  try {
    if (currentEditingNote?.id) {
      await updateDoc(doc(db, 'users', currentUser.uid, 'notes', currentEditingNote.id), {
        ...payload,
        updatedAt: serverTimestamp()
      });
    } else {
      await addDoc(noteCollectionRef(currentUser.uid), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    closeDialog();
  } catch (error) {
    alert(`Save failed: ${error.message}`);
  }
}

async function deleteNote(noteId) {
  if (!currentUser || !noteId) return;
  const confirmed = confirm('Delete this note permanently?');
  if (!confirmed) return;

  try {
    await deleteDoc(doc(db, 'users', currentUser.uid, 'notes', noteId));
    if (currentEditingNote?.id === noteId) closeDialog();
  } catch (error) {
    alert(`Delete failed: ${error.message}`);
  }
}

async function togglePin(note) {
  try {
    await updateDoc(doc(db, 'users', currentUser.uid, 'notes', note.id), {
      pinned: !note.pinned,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    alert(`Failed to pin note: ${error.message}`);
  }
}

function getFilteredNotes() {
  const byType = notes.filter((n) => activeFilter === 'all' || n.type === activeFilter);
  if (!searchTerm) {
    return byType;
  }

  return byType.filter((n) => {
    const haystack = [n.title, n.content, ...(n.tags || []), ...(n.checklist || []).map((item) => item.text)]
      .join(' ')
      .toLowerCase();

    if (searchTerm.startsWith('#')) {
      const tag = searchTerm.replace('#', '');
      return (n.tags || []).includes(tag);
    }

    return haystack.includes(searchTerm);
  });
}

function sortNotes(items) {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aDate = a.updatedAt?.seconds || 0;
    const bDate = b.updatedAt?.seconds || 0;
    return bDate - aDate;
  });
}

function renderNotes() {
  const visible = sortNotes(getFilteredNotes());
  els.notesList.innerHTML = '';

  if (!visible.length) {
    els.notesList.innerHTML = '<p class="muted">No notes found. Create your first entry.</p>';
    return;
  }

  visible.forEach((note) => {
    const node = els.template.content.firstElementChild.cloneNode(true);
    node.querySelector('.note-title').textContent = note.title || 'Untitled';
    node.querySelector('.note-meta').textContent = `${note.type.toUpperCase()} • ${formatDate(note.updatedAt)}`;
    node.querySelector('.note-content').textContent = note.content || '';

    const todoPreview = node.querySelector('.todo-preview');
    if (note.type === 'todo' && note.checklist?.length) {
      todoPreview.classList.remove('hidden');
      todoPreview.innerHTML = note.checklist.slice(0, 4)
        .map((item) => `<li>${item.done ? '✅' : '⬜'} ${item.text}</li>`)
        .join('');
    }

    const tagsWrap = node.querySelector('.tag-list');
    (note.tags || []).forEach((tag) => {
      const span = document.createElement('span');
      span.className = 'tag';
      span.textContent = `#${tag}`;
      tagsWrap.appendChild(span);
    });

    const pinBtn = node.querySelector('.pin-btn');
    pinBtn.textContent = note.pinned ? '📌' : '📍';
    pinBtn.addEventListener('click', () => togglePin(note));

    node.querySelector('.edit-btn').addEventListener('click', () => openDialog(note, false));
    node.querySelector('.delete-btn').addEventListener('click', () => deleteNote(note.id));

    els.notesList.appendChild(node);
  });
}

function subscribeToNotes(uid) {
  if (unsubscribeNotes) unsubscribeNotes();
  const q = query(noteCollectionRef(uid), orderBy('updatedAt', 'desc'), limit(PAGE_SIZE));
  unsubscribeNotes = onSnapshot(q, async (snapshot) => {
    notes = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    pageCursor = snapshot.docs[snapshot.docs.length - 1] || null;
    hasMore = snapshot.docs.length === PAGE_SIZE;
    els.loadMoreBtn.classList.toggle('hidden', !hasMore);
    renderNotes();
  }, (error) => {
    console.error(error);
    els.notesList.innerHTML = '<p class="error-text">Failed to load notes. Check Firestore rules.</p>';
  });
}

async function loadMoreNotes() {
  if (!currentUser || !pageCursor) return;
  try {
    const q = query(
      noteCollectionRef(currentUser.uid),
      orderBy('updatedAt', 'desc'),
      startAfter(pageCursor),
      limit(PAGE_SIZE)
    );

    const snap = await getDocs(q);
    const more = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    notes = [...notes, ...more];
    pageCursor = snap.docs[snap.docs.length - 1] || pageCursor;
    hasMore = snap.docs.length === PAGE_SIZE;
    els.loadMoreBtn.classList.toggle('hidden', !hasMore);
    renderNotes();
  } catch (error) {
    alert(`Could not load more notes: ${error.message}`);
  }
}

async function handleGoogleSignIn() {
  els.authError.textContent = '';
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  } catch (error) {
    els.authError.textContent = error.message;
  }
}

function applyTheme(theme) {
  const isLight = theme === 'light';
  document.documentElement.classList.toggle('light', isLight);
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
  els.themeToggle.textContent = isLight ? '☀️' : '🌙';
}

function initTheme() {
  const saved = localStorage.getItem('theme') || 'dark';
  applyTheme(saved);
}

function registerPwa() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js').catch(console.error);
  }
}

function addUiEvents() {
  els.signinBtn.addEventListener('click', handleGoogleSignIn);
  els.logoutBtn.addEventListener('click', () => signOut(auth));
  els.newNoteBtn.addEventListener('click', () => openDialog(null, false));
  els.closeDialogBtn.addEventListener('click', closeDialog);
  els.closeDumpBtn.addEventListener('click', closeDialog);
  els.saveNoteBtn.addEventListener('click', saveCurrentNote);
  els.deleteNoteBtn.addEventListener('click', () => deleteNote(currentEditingNote?.id));
  els.noteType.addEventListener('change', () => {
    toggleTypeFields();
    autoSaveDraft();
  });
  els.addChecklistItemBtn.addEventListener('click', () => {
    appendChecklistItem();
    updateTodoProgress();
  });
  els.searchInput.addEventListener('input', (e) => debouncedSearch(e.target.value));
  els.loadMoreBtn.addEventListener('click', loadMoreNotes);

  els.tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      els.tabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      activeFilter = tab.dataset.filter;
      renderNotes();
    });
  });

  [els.noteTitle, els.noteContent, els.noteTags, els.todoDueDate, els.notePinned, els.dumpEditor].forEach((input) => {
    input.addEventListener('input', autoSaveDraft);
    input.addEventListener('change', autoSaveDraft);
  });

  els.themeToggle.addEventListener('click', () => {
    const next = document.documentElement.classList.contains('light') ? 'dark' : 'light';
    applyTheme(next);
  });
}

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (!user) {
    if (unsubscribeNotes) unsubscribeNotes();
    notes = [];
    els.authView.classList.remove('hidden');
    els.appView.classList.add('hidden');
    els.newNoteBtn.classList.add('hidden');
    return;
  }

  els.userEmail.textContent = user.email;
  els.authView.classList.add('hidden');
  els.appView.classList.remove('hidden');
  els.newNoteBtn.classList.remove('hidden');
  subscribeToNotes(user.uid);
});

addUiEvents();
initTheme();
registerPwa();
