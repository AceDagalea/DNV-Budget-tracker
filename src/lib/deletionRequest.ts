/** The email that asks for an account to be deleted, for people who can't get into the app. */
export function deletionMailto(email: string, lang: 'es' | 'en'): string {
  const subject = lang === 'es' ? 'Eliminar mi cuenta de Cuenta' : 'Delete my Cuenta account';
  const body =
    lang === 'es'
      ? 'Hola:\n\nPor favor, eliminad mi cuenta de Cuenta y sus datos en la nube.\n\nEmail de la cuenta: \n\nGracias.'
      : 'Hello,\n\nPlease delete my Cuenta account and its cloud data.\n\nAccount email: \n\nThanks.';
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
