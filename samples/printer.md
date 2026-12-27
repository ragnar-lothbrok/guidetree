# Printer will not print
id: printer-help
kind: troubleshooter
language: en
stuck: help
whatsapp: 910000000000
A made-up example, written as a Markdown outline.

## model: Which printer do you have?
The model number is on the label under the paper tray.

type: text
label: Model number
max length: 20
next: signs

## signs: What do you see?
- The power light is off
  note: No light at all, even after pressing the button
- A paper light is blinking
- The page comes out blank
- An error code on the screen

next: power

## power: Is the printer switched on at the wall?
- Yes -> paper
- No -> switch-on

## switch-on: Switch it on
1. Push the plug fully into the socket.
2. Switch the socket on.
3. Press the power button for two seconds.

- It prints now -> fixed
- Still nothing -> help

## paper: How many sheets are in the tray?
type: number
unit: sheets
min: 0
max: 500

- at most 4 -> add-paper
- otherwise -> list

## add-paper: Add paper
Put at least 10 sheets in the tray and push it in until it clicks.

-> list

## list: Before you contact us
- [ ] The printer is switched on
- [ ] There are at least 10 sheets in the tray
- [ ] A photo of the blank page
  only if: signs is the-page-comes-out-blank
- [ ] The error code, written down
  only if: signs is an-error-code-on-the-screen
- [ ] The receipt (optional)

## fixed: Good, it prints again
outcome: good

## help: Send us this message
type: support
It has your model number and what you tried.
