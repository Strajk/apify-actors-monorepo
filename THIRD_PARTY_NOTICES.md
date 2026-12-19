# Third-party notices

Parts of this repository are copied or adapted from the projects below. Those
parts remain under their original licenses, reproduced here as they require.

## ESLint

Used in `packages/eslint-plugin-apify-actor/rules/prefer-apify-sdk-log.js`
(adapted from the `no-console` rule) and
`packages/eslint-plugin-apify-actor/rules/utils/eslint.js` (helpers from
`lib/rules/utils/ast-utils.js`). Source: https://github.com/eslint/eslint

```text
Copyright OpenJS Foundation and other contributors, <www.openjsf.org>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## eslint-plugin-unicorn and import-modules

`packages/eslint-plugin-apify-actor/rules/utils/eslint.js` contains helpers
from eslint-plugin-unicorn (`rules/utils/is-same-node.js` and
`rules/utils/is-shadowed.js`), and `packages/eslint-plugin-apify-actor/utils.js`
adapts import-modules. Both projects use the license below.
Sources: https://github.com/sindresorhus/eslint-plugin-unicorn and
https://github.com/sindresorhus/import-modules

```text
MIT License

Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## header-generator

The header order list in `actors/bike-24.ts` comes from
`src/data_files/headers-order.json` in https://github.com/apify/header-generator,
which is licensed under the Apache License 2.0:
https://www.apache.org/licenses/LICENSE-2.0
