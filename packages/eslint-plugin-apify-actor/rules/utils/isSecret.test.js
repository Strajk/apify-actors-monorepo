const fn = require(`./isSecret`)

const falsy = [
  `a`,
  `abc123`,
  `abc123ABC`,
  // Some specific examples from codebase
  `randomWaitBetweenRequests`,
  `12_priceIncludingVatInUSD`,
  `clickableElementsSelector`,
  `upgrade-insecure-requests`,
  `th:contains("Legislativní`,
  `div.pcoded-main-container`,
  `http://ncov.mohw.go.kr/en`,
  `COVID-19-SLOVENIA-HISTORY`,
  `lukaskrivka/google-sheets`,
  `.jpg?disableRedirect=true`,
]

describe(`_isSecret`, () => {
  test.each(falsy)(
    `%s is not secret`,
    (x) => {
      expect(fn(x))
        .toBe(false)
    },
  )

  // Fixed pseudo-random corpus: reproducible failures without a random dependency.
  const generated = []
  const alphabet = `abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789`
  let seed = 0x12345678
  for (let i = 0; i < 1000; i += 1) {
    let token = ``
    for (let j = 0; j < 25; j += 1) {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      token += alphabet[(seed >>> 0) % alphabet.length]
    }
    generated.push(token)
  }
  test.each(generated)(
    `%s is secret`,
    (x) => {
      expect(fn(x))
        .toBe(true)
    },
  )
})


test.each([null, undefined, 123, {}, `AAAAAAAAAAAAAAAAAAAAAAAAA`, `1111111111111111111111111`, `abc123Au9DNx9n02YPvGqNVew!`, `apify_api_YOUR_TOKEN`, `apify_api_short`])(`rejects non-tokens: %s`, value => {
  expect(fn(value)).toBe(false)
})

test(`recognizes modern prefixed tokens`, () => {
  // The repeated suffix would fail the legacy entropy check.
  for (const suffix of [`a`.repeat(20), `Z0`.repeat(20)]) {
    expect(fn([`apify`, `api`, suffix].join(`_`))).toBe(true)
  }
})
