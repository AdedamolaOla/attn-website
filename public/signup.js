const form = document.querySelector('#beta-signup');
const email = form.elements.email;
const button = form.querySelector('button');
const buttonText = button.querySelector('span');
const spinner = button.querySelector('.spinner');
const emailError = document.querySelector('#email-error');
const submitError = document.querySelector('#submit-error');
const confirmation = document.querySelector('.signup-confirmation');
const status = document.querySelector('#signup-status');
let submitting = false;

function showEmailError(message = '') {
  emailError.textContent = message;
  emailError.hidden = !message;
  email.setAttribute('aria-describedby', message ? 'email-error beta-availability' : 'beta-availability');
  if (message) {
    email.setAttribute('aria-invalid', 'true');
  } else {
    email.removeAttribute('aria-invalid');
  }
}

function showSubmitError(message = 'We couldn’t save your email. Try again.') {
  buttonText.textContent = 'Try again';
  submitError.textContent = message;
  submitError.hidden = false;
}

function setSubmitting(value) {
  submitting = value;
  button.disabled = value;
  email.readOnly = value;
  spinner.hidden = !value;
  button.setAttribute('aria-busy', String(value));
  buttonText.textContent = value ? 'Joining…' : 'Join the beta';
  status.textContent = value ? 'Joining the beta.' : '';
}

form.noValidate = true;

email.addEventListener('input', () => {
  if (email.getAttribute('aria-invalid') === 'true') showEmailError();
  if (!submitError.hidden) {
    submitError.hidden = true;
    buttonText.textContent = 'Join the beta';
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitting) return;

  email.value = email.value.trim();
  showEmailError();
  submitError.hidden = true;

  if (!email.validity.valid || !email.value.split('@')[1]?.includes('.')) {
    showEmailError('Enter a valid email address.');
    email.focus();
    return;
  }

  setSubmitting(true);
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: email.value }),
      signal: AbortSignal.timeout(12_000),
    });

    const result = await response.json().catch(() => null);
    const message = typeof result?.message === 'string' ? result.message : undefined;
    setSubmitting(false);

    if (response.status === 400 || response.status === 422) {
      showEmailError(message ?? 'Enter a valid email address.');
      email.focus();
      return;
    }

    if (!response.ok || result?.ok !== true) {
      showSubmitError(message);
      return;
    }

    form.hidden = true;
    confirmation.hidden = false;
    confirmation.focus({ preventScroll: true });
  } catch {
    setSubmitting(false);
    showSubmitError();
  }
});
