const $ = id => document.getElementById(id);
const messages = $('messages');

const chatHistory = [
  {
    role: 'system',
    content: 'Du er JARVIS, Thomas personlige AI-assistent. Du taler altid dansk. Du er intelligent, hjælpsom, rolig og præcis. Du hjælper Thomas med både hverdag og arbejde.'
  }
];

async function say(text) {
    addMessage('assistant', text);

    try {
        const response = await fetch('http://localhost:5055/', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ text: text })
        });

        if (!response.ok) {
            throw new Error('Piper kunne ikke svare');
        }

        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);

        audio.onended = () => URL.revokeObjectURL(audioUrl);
        await audio.play();

    } catch (error) {
        console.error('JARVIS stemmefejl:', error);
        console.log('Kunne ikke forbinde til Piper.');
    }
}

function addMessage(who, text) {
  const el = document.createElement('div');
  el.className = 'msg ' + (who === 'user' ? 'user' : 'assistant');

  if (who === 'assistant') {
    const lab = document.createElement('span');
    lab.className = 'msg-label';
    lab.textContent = 'JARVIS';
    el.append(lab);
  }

  el.append(document.createTextNode(text));
  messages.append(el);
  messages.scrollTop = messages.scrollHeight;
}

let tasks = JSON.parse(localStorage.getItem('jarvisTasks') || '[]');

function renderTasks() {
  const ul = $('taskList');
  ul.innerHTML = '';
  $('taskCount').textContent =
    tasks.filter(t => !t.done).length + ' AKTIVE';

  if (!tasks.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Ingen opgaver endnu.';
    ul.append(li);
    return;
  }

  tasks.forEach((t, i) => {
    const li = document.createElement('li');
    if (t.done) li.className = 'done';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = t.done;
    cb.addEventListener('change', () => {
      tasks[i].done = cb.checked;
      save();
    });

    const span = document.createElement('span');
    span.textContent = t.text;

    const del = document.createElement('button');
    del.className = 'delete';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Slet opgave');
    del.onclick = () => {
      tasks.splice(i, 1);
      save();
    };

    li.append(cb, span, del);
    ul.append(li);
  });
}

function save() {
  localStorage.setItem('jarvisTasks', JSON.stringify(tasks));
  renderTasks();
}

function addTask(t) {
  if (!t.trim()) return;
  tasks.unshift({ text: t.trim(), done: false });
  save();
  say('Opgaven er tilføjet: ' + t.trim());
}

$('taskForm').addEventListener('submit', e => {
  e.preventDefault();
  addTask($('taskInput').value);
  $('taskInput').value = '';
});

async function respond(raw) {
  const s = raw.trim();
  if (!s) return;

  addMessage('user', s);
  $('chatInput').value = '';

  const lower = s.toLowerCase();

  if (lower.startsWith('tilføj opgave:') ||
      lower.startsWith('tilfoej opgave:')) {
    addTask(s.split(':').slice(1).join(':'));
    return;
  }

  if (lower === 'vis opgaver' ||
      lower.includes('overblik over mine opgaver')) {
    const active = tasks.filter(t => !t.done);
    say(active.length
      ? 'Du har ' + active.length + ' aktive opgaver: ' +
        active.map(t => t.text).join(', ')
      : 'Du har ingen aktive opgaver.');
    return;
  }

  if (lower.startsWith('lav en note:')) {
    const notes = JSON.parse(localStorage.getItem('jarvisNotes') || '[]');
    notes.unshift({
      text: s.split(':').slice(1).join(':').trim(),
      date: new Date().toLocaleString('da-DK')
    });
    localStorage.setItem('jarvisNotes', JSON.stringify(notes));
    say('Noten er gemt lokalt på denne enhed.');
    return;
  }

  if (lower.includes('godmorgen') || lower.includes('god aften')) {
    say('Goddag. Jeg er klar. Du har ' +
      tasks.filter(t => !t.done).length +
      ' aktive opgaver. Hvad skal vi tage fat på?');
    return;
  }

  chatHistory.push({ role: 'user', content: s });

  try {
    const response = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'qwen2.5:3b',
        messages: chatHistory,
        stream: false
      })
    });

    if (!response.ok) {
      throw new Error('Fejl fra Ollama: ' + response.status);
    }

    const data = await response.json();
    const answer = data.message.content;

    chatHistory.push({ role: 'assistant', content: answer });
    say(answer);

  } catch (error) {
    chatHistory.pop();
    say('Jeg kan ikke få forbindelse til min AI-motor lige nu. Kontrollér, at Ollama kører på din PC.');
    console.error(error);
  }
}

$('chatForm').addEventListener('submit', e => {
  e.preventDefault();
  respond($('chatInput').value);
});

document.querySelectorAll('.module').forEach(b =>
  b.addEventListener('click', () => {
    const p = b.dataset.prompt;
    if (p === 'Lav en note: ') {
      $('chatInput').value = p;
      $('chatInput').focus();
    } else {
      respond(p);
    }
  })
);

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

$('mic').addEventListener('click', () => {
  if (!SpeechRecognition) {
    $('voiceTitle').textContent = 'Stemmeinput ikke understøttet';
    $('voiceStatus').textContent = 'Prøv Chrome eller skriv i feltet';
    return;
  }

  const rec = new SpeechRecognition();
  rec.lang = 'da-DK';
  rec.interimResults = false;

  rec.onstart = () => {
    $('voiceTitle').textContent = 'Jeg lytter…';
    $('voiceStatus').textContent = 'Tal nu';
  };

  rec.onresult = e => respond(e.results[0][0].transcript);

  rec.onerror = () => {
    $('voiceTitle').textContent = 'Kunne ikke høre dig';
    $('voiceStatus').textContent = 'Prøv igen eller skriv en besked';
  };

  rec.onend = () => {
    $('voiceTitle').textContent = 'Tryk for at tale';
    $('voiceStatus').textContent = 'Eller skriv en besked nedenfor';
  };

  rec.start();
});

renderTasks();

if ('serviceWorker' in navigator &&
    location.protocol.startsWith('http')) {
  window.addEventListener('load', () =>
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  );
}
