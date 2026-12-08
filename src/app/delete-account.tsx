import { Redirect } from 'expo-router';

/** English address for the public account-deletion page. */
export default function DeleteAccountRedirect() {
  return <Redirect href={{ pathname: '/eliminar-cuenta', params: { lang: 'en' } }} />;
}
