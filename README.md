# Carol

**Live: https://jmohak2004.github.io/carol/**

**A memory that only opens when you're all in the room.**

Seal a note or photo tonight. Each friend gets one bell. When you meet again, put your phones on the same table and let them sing. Each phone holds a piece of the key as a melody, and the memory opens only when enough of them are sung at once.

Then there's the **encore**: a second message that stays locked until *every* one of you is there. Three friends can open the memory without Dev. The three of them then find out that something else is waiting for Dev to show up.

No account, no app to install, no backend.

## Try it in 30 seconds

Open the site and press **Let them sing**. Drag a bell off the table to send someone home, and it will stay shut. Once it opens, drag Dev in for the encore. Only the air between those four bells is simulated; the melodies, the decoder and the encryption are the ones real phones use.

With real phones: **Seal a memory**, send each person their bell, then everyone turns the volume up and taps **Sing** and **Listen**. iPhones send sound to the quiet earpiece while the microphone is open, so on an iPhone you choose one: one phone listens, the rest sing.

## How it works

1. The memory is encrypted in the browser with AES-256-GCM. The key comes from a random 96-bit secret through HKDF-SHA-256.
2. The secret is split with Shamir's scheme over GF(256), so any *k* of *n* people can rebuild it. Each share sits in the capsule masked by a hash of its owner's **melody**, which is 96 random bits.
   - Why not sing the shares themselves? Any *k* Shamir shares determine all the others, so *k* people could fake a full house. Independent melodies let one song serve both rules: *k* melodies unmask enough shares for the memory, and only all *n* together derive the encore's key. The song gets no longer.
3. Each 12-byte melody becomes 48 notes, two bits per note, after a six-note opening phrase. One song lasts 7.56 seconds and loops.
4. Everyone sings **at the same time**. Each voice has its own four pitches near C, D, E, G, A or B, all between 1046 and 2048 Hz. That is under one octave, so the overtones of a loud nearby speaker land above everybody's notes.
5. Each phone measures all the pitches every 20 ms and folds the result onto the song's length, so repeats reinforce and noise averages out.
6. There is no checksum in the song. The capsule carries a fingerprint of every melody, so the decoder swaps the shakiest notes for their runners-up until one matches. That corrects errors without a single extra note.

## Tested

`npm test` puts six voices in a simulated room: noise louder than any voice, your own speaker 36 dB above the others, echo, clocks 100 ppm apart, and a clipping microphone. Each case opens in about one song. With one voice missing, or with another capsule's singer in the seat, it stays shut.

`npm run e2e` runs the built site in Chrome and feeds a recording of the other phones into its microphone.

## What it does not promise

- **It can't prove you are in the same room.** People who want to cheat can send each other their links or play a recording. Carol keeps the memory from any one person, or anyone holding fewer than *k* bells. It does not guard against a group who agree to open it early.
- **Your chat app can read the invites it carries.** If you send every bell through one unencrypted service, that service has every piece. Showing a code in person avoids this.
- **A melody that has been sung aloud has been heard.** Anyone recording nearby now has that piece.
- **Lost bells stay lost.** Pick a *k* below *n* if you want room for that.

## Run it

```bash
npm install
npm run dev
npm test
npm run e2e     # needs Google Chrome
npm run build   # static files in dist/, for any https host
```

Microphones only work over https or on localhost, so testing with phones needs a deployed copy.
