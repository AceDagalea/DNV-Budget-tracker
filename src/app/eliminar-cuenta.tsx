import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { getLanguage } from '../i18n';
import { APP_NAME, PRIVACY_EMAIL, PRIVACY_POLICY_URL } from '../lib/legal';
import { deletionMailto } from '../lib/deletionRequest';
import { Card, PrimaryButton, Screen, Seg, T } from '../ui/kit';
import { Lockup } from '../ui/Logo';
import { TAP_MIN, useTheme } from '../ui/theme';

type Lang = 'es' | 'en';

/**
 * Public page explaining how to delete a Cuenta account (Google Play's "delete account URL").
 * It needs no sign-in, works from a plain link (/eliminar-cuenta, or /delete-account in English),
 * and is written in both languages here rather than through tr(), so the language switch on the
 * page doesn't change the app's own language.
 */
export default function DeleteAccountPage() {
  const { c } = useTheme();
  const params = useLocalSearchParams<{ lang?: string }>();
  const [lang, setLang] = useState<Lang>(params.lang === 'en' || params.lang === 'es' ? params.lang : getLanguage());
  const t = TEXT[lang];

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = t.title;
      document.documentElement.lang = lang;
    }
  }, [lang, t.title]);

  const email = PRIVACY_EMAIL;
  return (
    <Screen max={720}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Lockup />
        <View style={{ width: 200 }}>
          <Seg
            options={[
              { key: 'es', label: 'Español' },
              { key: 'en', label: 'English' },
            ]}
            value={lang}
            onChange={setLang}
          />
        </View>
      </View>

      <T v="title" accessibilityRole="header" aria-level={1} style={{ fontSize: 34, lineHeight: 40 }}>
        {t.title}
      </T>
      <T v="body">{t.intro}</T>

      <Section title={t.inAppTitle}>
        {t.inAppSteps.map((s, i) => (
          <Step key={s} n={i + 1}>
            {s}
          </Step>
        ))}
        <T v="sub">{t.inAppNote}</T>
        {Platform.OS === 'web' && <PrimaryButton label={t.openWeb} onPress={() => router.push('/account')} />}
      </Section>

      <Section title={t.requestTitle}>
        <T v="body">{t.requestBody}</T>
        {email ? (
          <>
            <PrimaryButton accent label={t.requestButton} onPress={() => Linking.openURL(deletionMailto(email, lang))} />
            <T v="sub" selectable>
              {t.requestManual(email)}
            </T>
          </>
        ) : (
          <T v="bold">{t.requestNoEmail}</T>
        )}
        <T v="sub">{t.requestTiming}</T>
      </Section>

      <Section title={t.deletedTitle}>
        {t.deleted.map((s) => (
          <Bullet key={s}>{s}</Bullet>
        ))}
      </Section>

      <Section title={t.keptTitle}>
        {t.kept.map((s) => (
          <Bullet key={s}>{s}</Bullet>
        ))}
      </Section>

      <Section title={t.partialTitle}>
        <T v="body">{t.partial}</T>
      </Section>

      {PRIVACY_POLICY_URL ? (
        <Pressable onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} style={{ minHeight: TAP_MIN, justifyContent: 'center' }} accessibilityRole="link">
          <T v="bold" color={c.accent} style={{ textDecorationLine: 'underline' }}>
            {t.policy}
          </T>
        </Pressable>
      ) : null}
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <T v="h3" accessibilityRole="header" aria-level={2}>
        {title}
      </T>
      {children}
    </Card>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
        <T v="label" color="#fff" accessibilityLabel={`${n}.`}>
          {n}
        </T>
      </View>
      <T v="body" style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

function Bullet({ children }: { children: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <T v="body" color={c.icon} accessibilityElementsHidden importantForAccessibility="no">
        •
      </T>
      <T v="body" style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

const TEXT: Record<
  Lang,
  {
    title: string;
    intro: string;
    inAppTitle: string;
    inAppSteps: string[];
    inAppNote: string;
    openWeb: string;
    requestTitle: string;
    requestBody: string;
    requestButton: string;
    requestManual: (email: string) => string;
    requestNoEmail: string;
    requestTiming: string;
    deletedTitle: string;
    deleted: string[];
    keptTitle: string;
    kept: string[];
    partialTitle: string;
    partial: string;
    policy: string;
  }
> = {
  es: {
    title: `Eliminar tu cuenta de ${APP_NAME}`,
    intro: `${APP_NAME} es una app de presupuesto e impuestos para autónomos en España. Así puedes eliminar tu cuenta y los datos guardados en la nube. No hace falta iniciar sesión para leer esta página.`,
    inAppTitle: 'Desde la app (lo más rápido)',
    inAppSteps: [
      `Abre ${APP_NAME} en tu teléfono o en la app web e inicia sesión.`,
      'Ve a Ajustes › Cuenta y sincronización.',
      'Toca «Eliminar mi cuenta» y vuelve a tocar para confirmar.',
    ],
    inAppNote: 'La cuenta y los datos de la nube se eliminan al momento.',
    openWeb: 'Abrir la app web para eliminarla',
    requestTitle: '¿No puedes entrar en la app?',
    requestBody:
      'Escríbenos desde el email de tu cuenta pidiendo que la eliminemos. Te pediremos que confirmes la solicitud desde ese mismo email antes de borrar nada.',
    requestButton: 'Pedir la eliminación por email',
    requestManual: (email) => `O escribe a ${email} con el asunto «Eliminar mi cuenta».`,
    requestNoEmail: 'Escribe al email de contacto que aparece en nuestra política de privacidad, con el asunto «Eliminar mi cuenta».',
    requestTiming: 'Respondemos y eliminamos la cuenta en un plazo máximo de un mes.',
    deletedTitle: 'Qué se elimina',
    deleted: [
      'Tu cuenta: email e identificador de usuario.',
      'Tus claves de cifrado guardadas en la nube.',
      'La copia cifrada de tu presupuesto, facturas e impuestos en la nube (Supabase, Fráncfort, UE). Si compartes el presupuesto con tu pareja y sigue en él, conserva su propia copia.',
      'Las copias de seguridad de nuestro proveedor se sobrescriben en un plazo máximo de 30 días.',
    ],
    keptTitle: 'Qué no se elimina',
    kept: [
      'Los datos guardados en tus dispositivos. Bórralos en Ajustes › Borrar todos los datos, o desinstalando la app.',
      'Tus facturas emitidas, si las tienes en tu dispositivo. La ley te obliga a conservarlas al menos 4 años: expórtalas antes de borrar.',
      'Tu suscripción de App Store o Google Play. Eliminar la cuenta no la cancela: cancélala en la tienda.',
      'Las fotos y PDF leídos con IA: Cuenta no los guarda, y Anthropic solo los conserva un tiempo limitado según sus condiciones.',
    ],
    partialTitle: 'Borrar solo tus datos',
    partial:
      'Si quieres conservar la cuenta pero borrar tus datos, ve a Ajustes › Borrar todos los datos. Si tienes la sincronización activada, también se borran en la nube y en tus otros dispositivos.',
    policy: 'Leer la política de privacidad',
  },
  en: {
    title: `Delete your ${APP_NAME} account`,
    intro: `${APP_NAME} is a budget and tax app for self-employed workers (autónomos) in Spain. Here's how to delete your account and the data kept in the cloud. You don't need to sign in to read this page.`,
    inAppTitle: 'In the app (fastest)',
    inAppSteps: [
      `Open ${APP_NAME} on your phone or in the web app and sign in.`,
      'Go to Settings › Account & sync.',
      'Tap "Delete my account", then tap again to confirm.',
    ],
    inAppNote: 'Your account and cloud data are deleted straight away.',
    openWeb: 'Open the web app to delete it',
    requestTitle: "Can't get into the app?",
    requestBody:
      "Email us from your account's email address and ask us to delete it. We'll ask you to confirm from that same address before anything is deleted.",
    requestButton: 'Ask for deletion by email',
    requestManual: (email) => `Or write to ${email} with the subject "Delete my account".`,
    requestNoEmail: 'Write to the contact email in our privacy policy, with the subject "Delete my account".',
    requestTiming: 'We reply and delete the account within one month at most.',
    deletedTitle: 'What is deleted',
    deleted: [
      'Your account: email address and user ID.',
      'Your encryption keys stored in the cloud.',
      "The encrypted copy of your budget, invoices and tax details in the cloud (Supabase, Frankfurt, EU). If you share the budget with a partner who stays in it, they keep their own copy.",
      "Our provider's backups are overwritten within 30 days at most.",
    ],
    keptTitle: 'What is not deleted',
    kept: [
      'Data saved on your devices. Delete it in Settings › Delete all data, or by uninstalling the app.',
      'Invoices you issued, if they are on your device. Spanish law requires you to keep them for at least 4 years: export them before deleting.',
      'Your App Store or Google Play subscription. Deleting the account does not cancel it: cancel it in the store.',
      'Photos and PDFs read with AI: Cuenta does not keep them, and Anthropic keeps them only for a limited time under its terms.',
    ],
    partialTitle: 'Delete only your data',
    partial:
      'To keep the account but delete your data, go to Settings › Delete all data. With sync on, it is also deleted in the cloud and on your other devices.',
    policy: 'Read the privacy policy',
  },
};
