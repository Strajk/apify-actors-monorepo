exports.createProxyConfiguration = async ({
  proxyConfig,
  required = true,
  force = Apify.isAtHome(),
  blacklist = ['GOOGLESERP'],
  hint = [],
}) => {
  const configuration = await Apify.createProxyConfiguration(proxyConfig);

  // this works for custom proxyUrls
  if (Apify.isAtHome() && required) {
    if (!configuration || (!configuration.usesApifyProxy && (!configuration.proxyUrls || !configuration.proxyUrls.length)) || !configuration.newUrl()) {
      throw new Error('\n=======\nYou must use Apify proxy or custom proxy URLs\n\n=======');
    }
  }

  // check when running on the platform by default
  if (force) {
    // only when actually using Apify proxy it needs to be checked for the groups
    if (configuration && configuration.usesApifyProxy) {
      if (blacklist.some((blacklisted) => (configuration.groups || []).includes(blacklisted))) {
        throw new Error(`\n=======\nThese proxy groups cannot be used in this actor. Choose other group or contact support@apify.com to give you proxy trial:\n\n*  ${blacklist.join('\n*  ')}\n\n=======`);
      }

      // specific non-automatic proxy groups like RESIDENTIAL, not an error, just a hint
      if (hint.length && !hint.some((group) => (configuration.groups || []).includes(group))) {
        Apify.utils.log.info(`\n=======\nYou can pick specific proxy groups for better experience:\n\n*  ${hint.join('\n*  ')}\n\n=======`);
      }
    }
  }

  return configuration;
};

const crawler = new Apify.BasicCrawler({
  requestQueue,
  handleRequestTimeoutSecs: 120,
  useSessionPool: true,
  handleRequestFunction: async (context) => {
    const { request, session } = context;
    const { method, headers, payload } = request.userData;
    log.debug(`CRAWLER -- Processing ${request.url}`);

    // Send request
    const response = await httpRequest({
      url: request.url,
      method: method || 'GET',
      timeoutSecs: 120,
      ...(headers ? { headers } : {}),
      ...(payload ? { payload } : {}),
      ...(proxyConfiguration ? { proxyUrl: proxyConfiguration.newUrl(session.id) } : {}),
      abortFunction: (res) => res?.statusCode !== 200,
    }).catch((err) => {
      throw new Error(err);
    });

    // Add to context
    const data = response.body;
    context.data = data;
    context.$ = cheerio.load(data);

    // Redirect to route
    await router(request.userData.label, context);
  }
