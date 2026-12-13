# Cribbage-Rules!

Play two-player cribbage in your browser, against the computer or against a friend online.

**Play:** https://eliascapital.github.io/Cribbage-Rules/

## Modes

- **Play the bot**: the computer opponent picks its crib throws by working out which four cards score best on average, and pegs to grab points while avoiding easy 15s and 31s for you.
- **Play a friend online**: click *Play a friend online*, send the link to your friend, and the game starts when they open it and click *Join game*. The two browsers connect directly to each other (WebRTC via [PeerJS](https://peerjs.com)), so there is no server to run. If your friend drops off, they can rejoin with the same link while your tab stays open.

## Rules covered

Full standard scoring: fifteens, pairs, runs, flushes (5-card flush only in the crib), his nobs, his heels, pegging (15, 31, pairs/pair royal/double pair royal, runs, go, last card), game to 121 with skunk/double skunk shown at the end.

## Development

It is a static site with no build step. Serve the folder with any web server, for example:

```sh
python3 -m http.server 8000
```

Run the rules tests (scoring checks plus 300 simulated bot-vs-bot games):

```sh
node test/engine.test.mjs
```

Files: `js/engine.js` (rules and scoring), `js/bot.js` (computer player), `js/app.js` (interface and online play), `css/style.css`.
