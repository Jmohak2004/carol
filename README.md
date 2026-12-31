<p align="center">
  <a href="https://jmohak2004.github.io/carol/"><img src="docs/banner.png" alt="Carol. It takes all of us to remember." width="820"></a>
</p>

<h3 align="center">A memory that only opens when your friends' phones sing together.</h3>

<p align="center">
  <a href="https://jmohak2004.github.io/carol/"><b>🔔 Try it live</b></a> &nbsp;·&nbsp;
  <a href="#hear-it-in-30-seconds">30-second demo</a> &nbsp;·&nbsp;
  <a href="#how-a-song-becomes-a-key">How it works</a> &nbsp;·&nbsp;
  <a href="#what-carol-does-not-promise">Honest limits</a>
</p>

---

Somewhere in your group chat, 4,000 messages up, is the best night you ever had. Everyone has it. Nobody opens it.

**Carol makes a memory worth turning up for.** Seal a note or photo tonight and give each friend a **bell**. Next time you meet, put your phones on the table and let them sing. Each phone carries one piece of the key as a melody, and the memory opens only when enough of them are sung at once.

No account. No app to install. No backend.

<p align="center">
  <img src="docs/demo.gif" alt="Two bells sing and the memory stays shut. A third joins and it opens. Dev, the fourth, arrives and the encore opens." width="820"><br>
  <sub>The live app at double speed. Two bells: shut. Three: open. Then Dev turns up.</sub>
</p>

## The encore: for the friend who never makes it

Three of you can open the memory without Dev. Then the screen says:

> *It's open. But there's an encore, and it needs all four.*

The encore is a second message that stays locked until **every single one of you** is there. Suddenly the missing friend is the one everybody is calling.

## Hear it in 30 seconds

1. Open **[the live site](https://jmohak2004.github.io/carol/)** with your sound on.
2. Press **Let them sing**.
3. Drag a bell off the table. It stays shut, however long they sing.
4. Bring it back. It opens.
5. Drag Dev in for the encore.

Only the air between those four bells is simulated. The melodies, the decoder and the encryption are the ones real phones use.

<details>
<summary><b>Do it with real phones</b></summary>
<br>

1. Press **Seal a memory**, write something, and choose how many friends must be there.
2. Hand each person their bell by link, QR code or file.
3. When you meet, everyone turns the volume up and taps **Sing** and **Listen**.

**On iPhone:** sound goes to the quiet earpiece while the microphone is open, so each iPhone picks one job. One phone listens and the rest sing.

So far Carol has been tested in simulated rooms and desktop Chrome, not yet around a table of real phones. If you try it, [tell me how it went](https://github.com/Jmohak2004/carol/issues).

</details>

## How a song becomes a key

```mermaid
flowchart LR
  M["📷 Your memory"] -->|AES-256-GCM| C["🔒 Sealed capsule"]
  C --> A["🔔 Nani"] & B["🔔 Asha"] & K["🔔 Kabir"] & D["🔔 Dev"]
  A & B & K -->|any 3 sing| O["💌 Memory opens"]
  A & B & K & D -->|all 4 sing| E["✨ Encore opens"]
```

Every bell sings **at the same moment**, and each phone picks the others out of the chord by ear.

| | |
|---|---|
| 🎵 **48 notes** | carry each person's 96-bit melody, after a six-note opening phrase |
| ⏱️ **7.56 seconds** | for one song, then it loops |
| 🎶 **6 voices** | can sing at once, all within a single octave |
| 🧮 **0 extra notes** | spent on error correction |

### Three parts I'm proud of

**Three friends can't fake the fourth.** In ordinary secret sharing, any 3 pieces of a 3-of-4 key reveal the 4th, so three people could pretend Dev was there. In Carol every bell sings its own independent random melody, and the shares sit in the capsule, each masked by a hash of its owner's melody. Three melodies open the memory and say nothing about the fourth. The song gets no longer.

**Everyone fits in one octave.** Each voice has its own four pitches between 1046 and 2048 Hz. A loud phone's overtones land above everybody's notes instead of on top of them.

**It fixes wrong notes for free.** The capsule holds a fingerprint of every melody. If a note sounds shaky, the decoder tries its runner-up until a fingerprint matches.

<details>
<summary><b>The full recipe</b></summary>
<br>

1. The memory is encrypted in the browser with AES-256-GCM. Its key comes from a random 96-bit secret through HKDF-SHA-256.
2. That secret is split with Shamir's scheme over GF(256), so any *k* of *n* people can rebuild it. Each share is masked by a hash of its owner's melody.
3. The encore's key is derived from all *n* melodies together.
4. Each 12-byte melody becomes 48 notes at two bits per note.
5. Each phone measures every pitch each 20 ms and folds the result onto the length of the song, so repeats reinforce each other and noise averages out.

| Where to look | What's there |
|---|---|
| [`src/core/shamir.ts`](src/core/shamir.ts) | Splitting and rebuilding the secret |
| [`src/core/song.ts`](src/core/song.ts) | Turning bytes into melodies |
| [`src/core/ear.ts`](src/core/ear.ts) | Hearing six voices at once |
| [`src/core/capsule.ts`](src/core/capsule.ts) | Sealing, opening and the encore |

</details>

## Trying to drown it out

`npm test` puts six voices in a simulated room and makes life hard for them:

- 📢 noise louder than any single voice
- 🔊 your own speaker 36 dB louder than your friends'
- 🏛️ echo, drifting clocks and a clipping microphone

Each case opens in about one song. Take one needed voice away, or swap in a singer from another capsule, and it stays shut.

`npm run e2e` then runs the built site in Chrome and plays a recording of the other phones into its microphone.

## What Carol does not promise

Carol is for friends who want the moment, not for guarding secrets from them.

- **It can't prove you're in the same room.** A group that wants to cheat can share links or play a recording. Carol keeps the memory from anyone holding fewer than *k* bells.
- **Your chat app can read the invites it carries.** Send every bell through one unencrypted service and that service has every piece. Showing the QR code in person avoids this.
- **A melody sung aloud has been heard.** Anyone recording nearby now has that piece.
- **Lost bells stay lost.** Choose a *k* below *n* to leave room for that.

## Run it yourself

```bash
git clone https://github.com/Jmohak2004/carol.git
cd carol
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Crypto and decoder tests in simulated rooms |
| `npm run e2e` | The whole app in Chrome (needs Google Chrome) |
| `npm run build` | Static files in `dist/`, for any https host |

Microphones only work over https or on localhost, so testing with phones needs a deployed copy.

Built with TypeScript, Vite, the Web Audio API and [`@noble/hashes`](https://github.com/paulmillr/noble-hashes).

---

<p align="center"><b>Seal something tonight. Open it together next year.</b><br><a href="https://jmohak2004.github.io/carol/">jmohak2004.github.io/carol</a></p>
