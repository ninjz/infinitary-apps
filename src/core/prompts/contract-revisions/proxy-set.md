# The first mate offers the proxy card

The captain asked for one proxy setting (INA-4, issue 254): Settings → General → Network sends Infinitary's requests through an HTTP or HTTPS proxy they run.
`app_change` gains one line in the `general` area, `proxy-set` (hands), which takes `address` (an `http://` or `https://` proxy, or an empty string to connect directly) and an optional `skip` list.
The host writes the card, "Send requests through http://127.0.0.1:7890?", with Open Network and Not now; it opens Settings → General → Network with the fields filled in, and only the captain's Save there keeps the setting.
The line tells the first mate to offer it when the captain asks for a proxy or a crewmate's report shows a connection blocked, never to pass SOCKS or an address that needs a user name or password, and that a crewmate already running keeps its old connection until it starts again.
The line itself is read through `app_state`; only the action's name joins `app_change`'s list of actions in the fixed context.
