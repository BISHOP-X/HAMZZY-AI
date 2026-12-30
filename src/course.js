export const coursePriceNGN = 30000
export const price = '₦' + coursePriceNGN.toLocaleString('en-NG')
export const demos = [
  { id: 'outfit', title: 'Swap faces, transform a car and change outfits', duration: '0:57' },
  { id: 'photo', title: 'Make a photo talk and change your face', duration: '1:25' }
]

export const paymentNote = 'One payment for all lessons.'
export const topics = [
  'Make videos of yourself with celebrities',
  'Turn your car into a different model',
  'Change your voice with AI',
  'Make a still photo move and talk',
  'Swap faces with a character or celebrity',
  'Make an AI video from scratch',
  'Change your outfit in a video',
  'Learn the basics of AI and how to use it'
]

export const questions = [
  ['Can I take the class on my phone?', 'Yes. You can follow along on a phone with internet access. A laptop works too.'],
  ['Do I need video editing experience?', 'No. Start with the basics and replay each step as you practise.'],
  ['How much does the class cost?', 'The class costs ' + price + '. ' + paymentNote],
  ['Can I pay for the class now?', 'Payments aren’t open yet. You can <a href="#videos">watch the free examples</a> or <a href="#curriculum">see what you’ll learn</a>.'],
  ['How do I contact Hamzzy’s team?', 'Message <a href="https://t.me/hamzzytechteam">@hamzzytechteam on Telegram</a> or <a href="mailto:promisefestus832@gmail.com">email the support team</a>.']
]
