export function validateAuth(values, registration) {
  const errors = {};
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) ||
    values.email.trim().length > 254
  )
    errors.email = 'Enter a valid email address.';
  if (!values.password) errors.password = 'Enter your password.';
  else if (new TextEncoder().encode(values.password).length > 72)
    errors.password = 'Use at most 72 UTF-8 bytes for the password.';
  else if (registration && values.password.length < 12)
    errors.password = 'Use at least 12 characters.';
  if (registration) {
    for (const field of ['displayName', 'workspaceName']) {
      if (values[field].trim().length < 2 || values[field].trim().length > 80)
        errors[field] = 'Use between 2 and 80 characters.';
    }
  }
  return errors;
}
