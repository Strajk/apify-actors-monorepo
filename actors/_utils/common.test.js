import { parsePrice } from "./common.js"

jest.mock(`dotenv`, () => ({ config: () => {} }))
jest.mock(`filenamify`, () => value => value)
jest.mock(`crawlee`, () => ({}))
jest.mock(`@crawlee/memory-storage`, () => ({}))

test.each([
  [`1.099 €`, 1099],
  [`10.999 €`, 10999],
  [`124.99€`, 124.99],
  [`1.271,01 €`, 1271.01],
  [` <span>from</span>  120.99€`, 120.99],
])(`parses %s as %s`, (raw, amount) => {
  expect(parsePrice(raw)).toEqual({ amount, currency: undefined })
})
