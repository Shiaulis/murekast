import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    sectionTitle: 'Kinnitamata',
    sectionHint: 'Pöördumised, mille saatja pole veel e-kirjast kinnitanud. Nendest ei tule teavitusi.',
    sectionEmpty: 'Kinnitamata pöördumisi pole.',
    requester: 'Pöörduja',
    email: 'E-post',
    topic: 'Teema',
    sent: 'Saadetud',
    suspectedSpam: 'Võimalik rämpspost',
    suspectedSpamHint: 'Vormi kontrollid märkisid selle võimalikuks rämpspostiks, nii et kinnituskirja ei saadetud.',
    held: {
      'hidden-field': 'Võimalik rämpspost: peidetud väli täidetud',
      'many-from-address': 'Võimalik rämpspost: palju vorme ühelt aadressilt',
      'sent-too-fast': 'Võimalik rämpspost: saadetud liiga kiiresti',
      'pending-confirmation': 'Kirjata: varasem pöördumine kinnitamata',
      'daily-cap': 'Kirjata: päeva kinnituskirjad otsas',
    },
    heldHint: {
      'hidden-field': 'Täidetud oli väli, mida inimesed ei näe, kuid robotid täidavad. Kinnituskirja ei saadetud.',
      'many-from-address': 'Samalt internetiaadressilt tuli tunni jooksul üle 5 vormi. Kinnituskirja ei saadetud.',
      'sent-too-fast': 'Vorm saadeti vähem kui 3 sekundit pärast avamist või mitte meie lehelt. Kinnituskirja ei saadetud.',
      'pending-confirmation':
        'Samalt e-posti aadressilt saadetud varasem pöördumine ootas veel kinnitust, nii et teist kinnituskirja ei saadetud. Pöördujale öeldi, et ta kinnitaks varasema ja operaator vaatab selle üle. Kui varasem on kinnitatud, võid selle kinnitada käsitsi.',
      'daily-cap':
        'Sel päeval oli saadetud juba nii palju kinnituskirju, kui seade lubab, nii et seda ei saadetud. Pöördujale öeldi, et kirja ei tule ja operaator vaatab pöördumise üle.',
    },
    confirm: 'Kinnita käsitsi',
    confirmHint:
      'See jätab e-posti kontrolli vahele: kinnita ainult siis, kui tead, et pöördumise saatis see inimene, näiteks kui ta helistas.',
    confirmedBy: (name: string) => `Käsitsi kinnitanud ${name}`,
    delete: 'Kustuta pöördumine',
    deleteTitle: 'Kustutada pöördumine?',
    deleteBody: (name: string) => `Pöördumine, mille saatis ${name}, kustutatakse igalt poolt, ka pöörduja lehelt.`,
    deleteCannotUndo: 'Seda ei saa tagasi võtta.',
    deleteYes: 'Jah, kustuta',
    deleteNo: 'Ei, mine tagasi',
  },
  en: {
    sectionTitle: 'Unconfirmed',
    sectionHint: 'Requests the requester hasn’t confirmed from their email yet. They send no notifications.',
    sectionEmpty: 'No unconfirmed requests.',
    requester: 'Requester',
    email: 'Email',
    topic: 'Topic',
    sent: 'Sent',
    suspectedSpam: 'Suspected spam',
    suspectedSpamHint: 'The form’s checks marked this as suspected spam, so no confirmation email was sent.',
    held: {
      'hidden-field': 'Suspected spam: hidden field filled in',
      'many-from-address': 'Suspected spam: many forms from one address',
      'sent-too-fast': 'Suspected spam: sent too fast',
      'pending-confirmation': 'No email: earlier request unconfirmed',
      'daily-cap': 'No email: daily limit reached',
    },
    heldHint: {
      'hidden-field': 'A field that people don’t see but bots fill in was filled in. No confirmation email was sent.',
      'many-from-address': 'More than 5 forms came from the same internet address within an hour. No confirmation email was sent.',
      'sent-too-fast': 'The form was sent less than 3 seconds after it was opened, or not from our page. No confirmation email was sent.',
      'pending-confirmation':
        'An earlier request from the same email address was still waiting to be confirmed, so no second confirmation email was sent. The requester was told to confirm the earlier one and that an operator will look at this one. Once the earlier one is confirmed, you can confirm this one by hand.',
      'daily-cap':
        'As many confirmation emails as the setting allows had already been sent that day, so this one wasn’t. The requester was told no email is coming and an operator will look at the request.',
    },
    confirm: 'Confirm by hand',
    confirmHint:
      'This skips the email check: confirm only when you know this person sent it, for example because they phoned.',
    confirmedBy: (name: string) => `Confirmed by hand by ${name}`,
    delete: 'Delete the request',
    deleteTitle: 'Delete the request?',
    deleteBody: (name: string) => `The request sent by ${name} is deleted everywhere, including the requester’s page.`,
    deleteCannotUndo: 'This can’t be undone.',
    deleteYes: 'Yes, delete it',
    deleteNo: 'No, go back',
  },
});
