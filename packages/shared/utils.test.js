const { toSafeName } = require(`./utils.cjs`)

test(`turns actor titles into names safe for Apify and npm`, () => {
  expect(toSafeName(`Alza (alza.cz/sk) scraper`)).toBe(`alza-alza-cz-sk-scraper`)
  expect(toSafeName(`CSFD (csfd.cz) charts scraper`)).toBe(`csfd-csfd-cz-charts-scraper`)
  expect(toSafeName(`a <b> c: d`)).toBe(`a-b-c-d`)
  expect(toSafeName(``)).toBe(``)
  expect(toSafeName(undefined)).toBe(``)
})

test(`strips accents, including letters remove-accents leaves alone`, () => {
  expect(toSafeName(`Žluťoučký kůň`)).toBe(`zlutoucky-kun`)
  expect(toSafeName(`Cửa hàng xe đạp`)).toBe(`cua-hang-xe-dap`)
  expect(toSafeName(`Straße Fahrräder`)).toBe(`strasse-fahrrader`)
})
