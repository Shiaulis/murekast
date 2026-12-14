import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    title: 'Saada pöördumine',
    intro:
      'Kirjelda, millega abi vajad, või saada idee või tagasiside. Pärast saatmist saad e-kirja, et pöördumine kinnitada.',
    noPasswords: 'Ära saada paroole. Keegi meist ei küsi kunagi sinu parooli.',
    name: 'Nimi',
    email: 'E-post',
    emailHint: 'Siia saadame kinnituse ja vastused.',
    topic: 'Teema',
    priority: 'Prioriteet',
    description: 'Mis on lahti?',
    descriptionHint: 'Kirjuta oma sõnadega, mis juhtus ja mida sa juba proovisid.',
    partAbout: 'Millest on jutt?',
    partYou: 'Kuidas sinuga ühendust saame',
    partMore: 'Räägi lähemalt',
    send: 'Saada pöördumine',
    sendNext: 'Seejärel saad e-kirja, et see kinnitada.',
    fixErrors: 'Palun paranda märgitud väljad.',
    errors: {
      name: 'Kirjuta oma nimi.',
      email: 'Kirjuta oma e-posti aadress.',
      emailInvalid: 'Kontrolli e-posti aadressi: see ei paista õige.',
      emailDomain: (domains: string) =>
        `Selle aadressiga ei saa pöördumist saata. Kasuta aadressi, mis lõpeb: ${domains}`,
      topic: 'Vali teema.',
      priority: 'Vali prioriteet.',
      description: 'Kirjuta, mis on lahti.',
      tooLong: (max: number) => `Liiga pikk: kõige rohkem ${max} märki.`,
    },
    sentTitle: 'Kontrolli oma e-posti',
    sentBody:
      'Saadame sulle e-kirja. Kinnita pöördumine kirjas oleva nupuga: enne seda ei hakka keegi sellega tegelema.',
    sentSpam: 'Kui kirja mõne minuti jooksul ei tule, vaata ka rämpsposti kausta.',
    sentEarlier:
      'Kui mõni sinu varasem pöördumine ootab veel kinnitust, uut kirja ei tule: kinnita see varasema kirja nupuga ja operaator vaatab ka selle pöördumise üle.',
    savedTitle: 'Pöördumine on salvestatud',
    savedBody:
      'Saime sinu pöördumise kätte, aga täna me rohkem kinnituskirju ei saada, nii et seekord e-kirja ei tule.',
    savedNothingToDo: 'Sul pole vaja midagi teha ega pöördumist uuesti saata: operaator vaatab selle üle.',
  },
  en: {
    title: 'Send a request',
    intro:
      'Tell us what you need help with, or send an idea or feedback. After sending, you get an email to confirm your request.',
    noPasswords: 'Do not send passwords. None of us will ever ask for your password.',
    name: 'Name',
    email: 'Email',
    emailHint: 'We send the confirmation and our answers here.',
    topic: 'Topic',
    priority: 'Priority',
    description: 'What’s wrong?',
    descriptionHint: 'In your own words: what happened, and what you have already tried.',
    partAbout: 'What is it about?',
    partYou: 'How we reach you',
    partMore: 'Tell us more',
    send: 'Send request',
    sendNext: 'Next, you get an email to confirm it.',
    fixErrors: 'Please fix the marked fields.',
    errors: {
      name: 'Write your name.',
      email: 'Write your email address.',
      emailInvalid: 'Check the email address: it doesn’t look right.',
      emailDomain: (domains: string) => `Requests can’t be sent from this address. Use one that ends in: ${domains}`,
      topic: 'Choose a topic.',
      priority: 'Choose a priority.',
      description: 'Write what’s wrong.',
      tooLong: (max: number) => `Too long: at most ${max} characters.`,
    },
    sentTitle: 'Check your email',
    sentBody:
      'We’re sending you an email. Confirm your request with the button in it: nobody starts on it before that.',
    sentSpam: 'If it doesn’t arrive in a few minutes, look in your spam folder too.',
    sentEarlier:
      'If an earlier request of yours is still waiting to be confirmed, no new email comes: confirm that one with the button in its email, and an operator will look at this one.',
    savedTitle: 'Your request is saved',
    savedBody:
      'We received your request, but we send no more confirmation emails today, so no email is coming this time.',
    savedNothingToDo: 'You don’t need to do anything or send it again: an operator will look at it.',
  },
});

export type RequestFormText = (typeof text)['et'];
