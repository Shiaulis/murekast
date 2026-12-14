import { defineText } from '../i18n.js';

/** The staff side of messages: the request view's part, its refusals and both emails. */
export const text = defineText({
  et: {
    messages: 'Sõnumid',
    none: 'Sõnumeid veel pole.',
    seenByRequester: 'Sõnumeid näeb ka pöörduja ja ta saab iga sõnumi kohta e-kirja.',
    requester: (name: string) => `${name} (pöörduja)`,
    signedAs: (author: string, signer: string) => `${author} (allkirjaga ${signer})`,
    willBeSignedAs: (signer: string) => `Pöörduja näeb allkirjana: ${signer}`,
    message: 'Uus sõnum pöördujale',
    send: 'Saada sõnum',

    refusedTitle: 'Sõnumit ei saadetud',
    refusedEmpty: 'Sõnum on tühi: kirjuta midagi.',
    refusedTooLong: (max: number) => `Sõnum on liiga pikk: kuni ${max} märki.`,
    refusedUnconfirmed: 'Pöördumine on kinnitamata: pöördujale ei saa kirjutada enne, kui ta on oma e-posti aadressi kinnitanud.',
    back: 'Tagasi pöördumise juurde',

    toRequesterSubject: (priority: string) => `Uus sõnum sinu pöördumise kohta [${priority}]`,
    toRequesterIntro: (signer: string) => `${signer} kirjutas sinu pöördumise kohta:`,

    toStaffSubject: (priority: string, topic: string) => `Uus sõnum pöördujalt [${priority}]: ${topic}`,
    toStaffIntro: (requester: string) => `${requester} kirjutas oma pöördumise kohta:`,
    toStaffReopened: (status: string) => `Pöördumine on nüüd jälle olekus „${status}“.`,
    toStaffButton: 'Ava pöördumine',
    toStaffReplyByEmail: 'Sellele kirjale vastates saadad sõnumi pöördujale: ta näeb seda. Märkuse jaoks ava pöördumine.',
  },
  en: {
    messages: 'Messages',
    none: 'No messages yet.',
    seenByRequester: 'The requester sees messages too, and gets an email for each one.',
    requester: (name: string) => `${name} (requester)`,
    signedAs: (author: string, signer: string) => `${author} (signed as ${signer})`,
    willBeSignedAs: (signer: string) => `The requester will see it signed: ${signer}`,
    message: 'New message to the requester',
    send: 'Send message',

    refusedTitle: 'The message was not sent',
    refusedEmpty: 'The message is empty: write something.',
    refusedTooLong: (max: number) => `The message is too long: at most ${max} characters.`,
    refusedUnconfirmed: 'The request is unconfirmed: nobody can write to the requester until they have confirmed their email address.',
    back: 'Back to the request',

    toRequesterSubject: (priority: string) => `New message on your request [${priority}]`,
    toRequesterIntro: (signer: string) => `${signer} wrote on your request:`,

    toStaffSubject: (priority: string, topic: string) => `New message from the requester [${priority}]: ${topic}`,
    toStaffIntro: (requester: string) => `${requester} wrote on their request:`,
    toStaffReopened: (status: string) => `The request is now back in “${status}”.`,
    toStaffButton: 'Open the request',
    toStaffReplyByEmail: 'Replying to this email sends a message to the requester, who will see it. For a note, open the request.',
  },
});
