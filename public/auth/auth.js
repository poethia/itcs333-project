const page = document.body.dataset.page;
const message = document.getElementById('message');

function notify(text, success = false) {
  message.textContent = text;
  message.classList.toggle('success', success);
  message.hidden = false;
}

async function request(path, method = 'GET', data) {
  const options = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' }
  };

  if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }

  const res = await apiFetch('/api/auth/' + path, options);
  if (!res) return null;

  try {
    return {
      ok: res.ok,
      status: res.status,
      body: await res.json()
    };
  } catch (_) {
    notify('The server returned an unexpected response. Please try again.');
    return null;
  }
}

function showError(result) {
  const messages = {
    USERNAME_TAKEN: 'That username is already taken.',
    INVALID_CREDENTIALS: 'Incorrect username or password.',
    AUTH_REQUIRED: 'Please sign in first.',
    VALIDATION:
      'Check your username and password. Username: up to 50 characters; password: up to 72 UTF-8 bytes.'
  };

  notify(
    messages[result.body.error] ||
    'Unable to complete the request. Please try again.'
  );
}

const form = document.getElementById('auth-form');

if (form) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.hidden = true;
    hideBanner();

    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;

    if (!username) {
      notify('Enter your username.');
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      notify('Password must be at most 72 UTF-8 bytes.');
      return;
    }

    if (
      page === 'register' &&
      password !== form.elements.confirm.value
    ) {
      notify('Passwords do not match.');
      return;
    }

    const button = form.querySelector('button');
    button.disabled = true;

    try {
      const result = await request(page, 'POST', {
        username,
        password
      });

      if (!result) return;

      if (!result.ok) {
        showError(result);
        return;
      }

      form.reset();

      if (page === 'login') {
        window.location.assign('index.html');
      } else {
        notify(
          'Account created successfully. You can now sign in using the link below.',
          true
        );
      }
    } finally {
      button.disabled = false;
    }
  });
}

if (page === 'index') {
  (async () => {
    const result = await request('me');
    document.getElementById('loading').hidden = true;

    if (!result) return;

    if (result.status === 401) {
      document.getElementById('guest').hidden = false;
      return;
    }

    if (!result.ok) {
      showError(result);
      return;
    }

    document.getElementById('account-name').textContent =
      result.body.username;

    document.getElementById('account-id').textContent =
      result.body.id;

    document.getElementById('account-role').textContent =
      result.body.is_admin ? 'Administrator' : 'Student';

    document.getElementById('account').hidden = false;
  })();

  document.getElementById('logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    hideBanner();

    try {
      const result = await request('logout', 'POST', {});

      if (!result) return;

      if (!result.ok) {
        showError(result);
        return;
      }

      window.location.assign('/');
    } finally {
      button.disabled = false;
    }
  });
}