export const coursePriceNGN = 30000
export const price = '₦' + coursePriceNGN.toLocaleString('en-NG')
export const demos = [
  { id: 'outfit', title: 'Swap faces, transform a car and change outfits', duration: '0:57' },
  { id: 'photo', title: 'Make a photo talk and change your face', duration: '1:25' }
]

export const paymentNote = 'One payment for all lessons.'
export const topics = [
  'Make videos with celebrities and label them as AI edits',
  'Turn your car into a different model',
  'Change your voice with AI',
  'Make a still photo move and talk',
  'Swap faces with a character or celebrity',
  'Make an AI video from scratch',
  'Change your outfit in a video',
  'Learn the basics of AI and how to use it'
]

export const questions = [
  ['What can I practise with?', 'Use your own photos and videos or get permission first. Never use another person’s face or voice to deceive someone or create intimate images without consent.'],
  ['Can I take the class on my phone?', 'Yes. You can follow along on a phone with internet access. A laptop works too.'],
  ['Do I need video editing experience?', 'No. Start with the basics and replay each step as you practise.'],
  ['How much does the class cost?', 'The class costs ' + price + '. ' + paymentNote],
  ['Can I pay in parts?', 'Yes. Each transfer adds to your wallet. Once you reach ' + price + ', you automatically pay for the class. Any extra money stays in your wallet.'],
  ['How do I get my lessons?', 'After you pay, open My account for class details. Use the same email or Google account you paid with.']
]
