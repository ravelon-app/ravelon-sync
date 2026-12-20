# Agent relay v1

## Mobile alerts

With the explicitly configured HTTPS push relay, capabilities add optional
`attention:1`; otherwise it is absent and `POST /v1/push/devices` stores no
token and answers `{registered:false}`. iOS registers its APNs token,
environment and `app.ravelon.ios` topic. Android uses `platform: "android"`, a
case-sensitive Firebase Installation ID as `token`, matching environment and package
(`app.ravelon.android` for production, `app.ravelon.android.debug` for development),
and a random 32-character lowercase hex `binding`. Optional boolean
`agentAlerts` defaults false. A live session owns its registration. Token rotation and
`DELETE /v1/push/devices` remove that session's old opaque relay subscription;
deletion answers 204. Failed remote removals stay in a durable outbox and
retry on later requests and once per minute. Expired/revoked/disabled sessions
are excluded immediately; maintenance queues their remote removal. Account
deletion removes local registrations. Remote subscriptions also expire at
the session deadline, at most sixty days after registration.

The owning live session may post `{v:1,event,ref,excludedDeviceIds?}` to
`/v1/agents/hosts/:id/attention`. Events are exactly `approval`, `input`,
`planReady`, `failed`, `completed`. The host UUID and optional excluded device
UUIDs are canonical lowercase; up to 100 unique exclusions temporarily filter
this account's devices and are never stored or forwarded. `ref` is canonical
base64url with 40 through 512 ASCII characters and at least 28 sealed bytes. Extra fields, titles,
paths and plaintext thread IDs are refused. This free self-hosted path has no
Cloud licence or payment check.

Selection requires an enabled account, opted-in mobile registration, matching
device ownership and a live unrevoked/unexpired refresh session. Registration
revalidates after remote HTTP, so sign-out or a newer registration in flight
cannot enable a stale device. Its random `rps_` ID changes on registration,
and cleanup never deletes a newer account's registration. The configured
relay receives only selected opaque IDs and
`{type:agentAttention,v:1,hostId,event,ref}`. Existing sync mutations forward
`{type:vaultChanged,cursor}` to live vault-member devices independently of the
agent-alert preference.

The database enforces one event per host per ten seconds, sixty per sliding
hour, across replicas. Rate timestamps expire after an hour of inactivity.
A 429 has bounded `Retry-After` (1 through 3600 seconds); relay failures return
503 and retry guidance, without including upstream bodies or credentials.
202 `{accepted:number}` means accepted for processing, not displayed.

`server/test/agent-attention.test.ts` exercises actual Fastify routes and an
injected relay HTTP transport. Cloud tests capture APNs and FCM payloads. Final
mobile acceptance requires a signed build, a device and its push provider.

The agent relay connects two authenticated sessions of the same account to a
running desktop host. It is independent of encrypted vault record sync and its
`vaultChanged` hints. The server forwards opaque JSON bodies without decrypting,
persisting, replaying or logging them. A controller still needs the desktop's
explicit end-to-end grant; account membership grants no execution rights.

## Ravelon Remote Connect

By default the account service offers no iroh nodes. The existing WebSocket
keeps account authorization, device revocation, signaling and fallback for
agent traffic. Opted-in devices can try direct connections without a node.
A direct connection discloses IP addresses to the other device. SSH requires
a separate host opt-in and runs inside the encrypted iroh connection only.

Set both `IROH_RELAYS` (one to sixteen distinct comma-separated HTTPS
origins without credentials, paths, query or fragment) and
`IROH_ADMISSION_TOKEN` (an independent random secret, e.g. generated with
`openssl rand -hex 32`). Keep secrets outside version control and logs.
Only the ordered list of origins goes into the optional `remoteRelays`
field for authorized callers of `GET /v1/agents/capabilities`. Clients
keep this in their networking layer. The addresses are discoverable by
the client and network operator. The bearer secret stays on the servers.

The authenticated host sends `POST /v1/agents/hosts/:id/remote` with
`{routeId, host, controller}`. The two keys are distinct 64-character
lowercase hex endpoint IDs reserved for this live account route (204).
A second route cannot reuse either ID. Each node calls
`POST /v1/agents/remote/admit` with its bearer token and
`X-Iroh-Endpoint-Id`. Only a live authorized pair receives HTTP 200 and
the plain text `true`. Removing a socket clears both reservations. The node
checks admission on connection. The apps also close active tunnels on lease
loss. Restrict callback access to the node network where possible.

Each new route starts on a randomly chosen node. If it fails to come
online the host tries the rest by reachability and latency. Each node must
have its own origin so both peers reach the same instance. This spreads
new sessions, with no guarantees about equal bandwidth or migration of
a live stream. The directory, admission callbacks and both sockets need
the same in-memory hub. Multiple data nodes do not make that hub redundant.

### Optional managed nodes for Ravelon Cloud

Use this setup only with a Cloud account API that supports node management.
For a self-hosted Sync account API use the environment setup below. The
standalone relay and reporter require no changes to Sync.

1. Give each node a separate public DNS name, TLS certificate, TCP 443
   and UDP 7842. Allow outbound HTTPS to the final account API origin.
   On each host run from this repository with Python 3 and Docker Compose.
   Replace the example origins. Choose a new private directory outside the
   checkout. Run with permission to create it.

   ```sh
   python3 deploy/remote-connect/setup_managed.py \
     --directory /etc/ravelon/node1 \
     --node https://node1.example.org --api https://api.example.org
   ```

2. In **Admin → Agent relay → Ravelon Remote Connect → Add node**, enter
   the same node origin, a name, a session limit and the printed SHA-256
   fingerprint. Keep the generated `node.env` private on this host. Never
   paste the bearer key into the console. Place the certificate chain and
   key as `fullchain.pem` and `privkey.pem` under `/etc/ravelon/node1/config`.
   Make both readable by container UID 65532 and restrict other key access.
3. Clear any previously exported `IROH_CONFIG_DIR`, `IROH_ACCOUNT_ORIGIN`
   or `IROH_ADMISSION_TOKEN` to avoid overriding the generated settings.

   ```sh
   docker compose --env-file /etc/ravelon/node1/node.env \
     -f deploy/remote-connect/compose.yaml \
     -f deploy/remote-connect/compose.managed.yaml up -d --build
   ```

4. Verify the first report appears and test connectivity from two devices.
   The reporter reads private loopback metrics on TCP 9090 every 15 seconds.
   Do not publish that port. Only aggregate byte and connection counters
   leave the node. Reports expire after 50 seconds. Repeat with a fresh
   directory and key on each host. When migrating from an environment
   pool, switch to managed nodes in the console after reports arrive.
5. For maintenance, drain sessions in the console first. Use the same
   Compose command with `down` in place of `up -d --build` to stop both
   services. Restart after replacing certificates. To rotate a key,
   prepare a new directory, install the certificates, update the fingerprint
   in the console and start with the new env file. Verify the new report
   before enabling the node again.

### Running your own nodes with a self-hosted Sync API

1. On each node copy `deploy/remote-connect/relay.example.toml` to an
   absolute directory outside the checkout as `relay.toml`. Set the public
   origin for this node and the HTTPS admission URL of your account API.
   Use the final URL without redirects. Provide the matching TLS
   `fullchain.pem` and `privkey.pem` in the directory. Grant the container
   UID 65532 read access and restrict other access to the key.
2. Export `IROH_CONFIG_DIR` pointing at that directory and the same
   `IROH_ADMISSION_TOKEN` as the account API. Publish TCP 443 for TLS
   and UDP 7842 for address discovery. Use a separate machine or IP
   from the website if it already listens on 443. Allow outbound HTTPS
   to the account API. Run from the repository root on each node.

   ```sh
   docker compose -f deploy/remote-connect/compose.yaml config --quiet
   docker compose -f deploy/remote-connect/compose.yaml up -d --build
   ```
3. Configure and restart Sync with both variables, enable Remote Connect
   on two authorized devices and verify the connection. Test each node
   independently and deny an unregistered endpoint. Restrict access to
   the callback and size bandwidth limits for the expected traffic.
4. Restart the node after replacing its certificate. To retire a node,
   remove its origin from the API configuration first, let sessions drain
   and use `docker compose -f deploy/remote-connect/compose.yaml down`.
   Clear both API variables to disable the pool entirely.

## Agent webhooks

A host asks for the extension with `X-Ravelon-Webhooks: 1` on the existing
capabilities request. Only an eligible account receives `webhooks:1`. Omission
means unsupported. Older clients see their previous response. The public
publisher endpoint below is separate from the authenticated relay API.

The host session periodically sends its complete enabled set to
`POST /v1/agents/hosts/:id/webhooks` as
`{v:1,mailbox,sources:[{digest,recipient,signatureHeader,hold}],ack:[id]}`.
Only the exact live login session owning the host can publish, read or acknowledge.
Each vault generates a separate opaque mailbox UUID. Switching vaults never
acknowledges or removes the earlier mailbox's entries. There are at most 32
distinct routes per host across mailboxes and 64 acknowledgments per call.
Each digest is the lowercase hexadecimal SHA-256 of the ASCII endpoint key.
The recipient is the host's uncompressed P-256 point encoded as unpadded
base64url. A signature header is a lowercase name or null. Use a fresh route
key when changing recipients or the signature header. Removing a route deletes
its queued events. Switching buffering off drops previously buffered events.
The response `{v:1,items:[{id,digest,receivedAt,envelope}],more}` returns up to
16 deliveries and 2 MiB of envelopes. Acknowledgments are idempotent and scoped
to this host. The host must persist delivery IDs before acknowledging or running.

A publisher posts to `/v1/agents/hooks?key=<key>` over HTTPS. This independent
capability is 32 random bytes in canonical unpadded base64url. It must never
be an account credential. Keep query strings, headers and bodies out of
reverse-proxy, CDN and application logs. Rotate the key after suspected exposure.
The service accepts JSON, JSON media types ending in `+json`, plain text and
URL-encoded forms up to 1 MiB. It sees publisher bytes transiently, excludes
credential and proxy metadata, and encrypts the original body and allowed
metadata before storage. The publisher signature, when configured, is required
once as a separate field. Only the host possesses the signing secret and can
verify the signature on the exact bytes. HTTP 202 confirms queue acceptance.
It does not confirm signature validity, a matching filter or task execution.

Each envelope is a [compact JWE](https://www.rfc-editor.org/rfc/rfc7516#section-3.1)
using [ECDH-ES](https://www.rfc-editor.org/rfc/rfc7518#section-4.6) with a fresh
P-256 sender key, A256GCM and `apv` set to the route digest bytes. The JSON
plaintext contains `{v:1,hostId,id,digest,receivedAt,headers,query,signature,body}`.
The service replaces `Idempotency-Key` with a route-specific HMAC-SHA256
in the reserved `x-ravelon-retry-id` envelope field inside `headers`. It drops
caller-supplied values of that field. Only the local duplicate check consumes
it. Neither the original key nor the digest is part of workflow input.
The body is unpadded base64url. Timestamps are epoch milliseconds. The host
compares the inner identifiers and timestamp with its local scope and delivery
record. Encryption protects stored data. It does not authenticate the publisher.

By default the host must have an active relay socket and a renewal within
60 seconds. Live events expire after 60 seconds. Explicit `hold:true` permits
offline buffering for at most 24 hours. Every route expires after 24 hours
without renewal. An expired, disabled or revoked session cannot receive events.
A host can queue 64 deliveries or 8 MiB, whichever is reached first. Each
route accepts 60 events per rolling minute. HTTP 429 indicates backpressure,
503 means offline or unavailable, and 404 covers unknown or revoked routes.
Removal of a host cascades to its routes and encrypted deliveries.

## HTTP contract

Every relay control request uses `Authorization: Bearer <access token>`, with a live device
session. Tokens in query parameters are refused by the strict relay query schema.
A device ID identifies an account login session, not a physical computer.

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /v1/agents/capabilities` | Authenticated account | `{protocol:1,enabled:true,canConnect,hostLimit}` |
| `POST /v1/agents/hosts` | `{clientId,label}`; relay entitlement | `{id,label,online:false}` (200) |
| `GET /v1/agents/hosts` | Authenticated account | `{hosts:[{id,label,online}]}` |
| `DELETE /v1/agents/hosts/:id` | Registered owner session | Empty 204 |

Client and server routing IDs are canonical lowercase UUIDs. Labels are trimmed,
nonempty and at most 120 characters. The client supplies its persistent clientId;
the server creates the host routing ID. A live host cannot be claimed or removed
by another login session, even within the same account. Registration serializes
per-account quota checks. It first removes that account's registrations whose
owner has no live refresh session, closes their connections and creates a new
routing ID when the client registers again. Old grants require fresh pairing.
Owners may list or delete registrations after their entitlement ends.

## WebSocket contract

`/v1/agents/relay?hostId=<uuid>&role=host|controller` accepts the bearer header.
The host role requires the registered owner session; the controller role requires
the same account and current relay entitlement. An offline host closes controller
connections with 1008 `host_offline`. Host replacement, removal or revocation closes
all attached controllers. Messages sent during connection setup are refused.

| Sender | JSON message | Receiver |
| --- | --- | --- |
| Server | `{type:"connected",routeId,deviceId}` | New controller |
| Server | `{type:"controllerJoined",routeId,deviceId}` | Host |
| Server | `{type:"controllerLeft",routeId}` | Host |
| Controller | `{type:"frame",body}` | Host receives `{type:"frame",routeId,deviceId,body}` |
| Host | `{type:"frame",routeId,body}` | Only that controller receives `{type:"frame",body}` |

The body must be a JSON object. Sender/device IDs are never accepted from clients.
Unknown fields, invalid roles/IDs, binary and malformed frames close the connection.
The service does not inspect the encrypted packet or the initial grant join body.
Hosts cannot address controllers of another host.
Replies to controller routes that have already closed are discarded without
disconnecting the host or its other controllers.

Both endpoints' account, token, device, host and relay permissions are checked
before every forwarded frame and every 25 seconds while idle. Database errors
fail closed; authorization has a five-second deadline. Protocol ping/pong frames
keep idle connections alive; a missing pong closes the routes. Send buffers and
pending authorization buffers are each capped at 2 MiB. There is no offline queue.
Shutdown clears the routing maps and closes connections.

Limits are 1 MiB UTF-8 for the final encoded JSON frame, 30 application frames and
8 MiB per one-second window per connection, and eight controllers per host.
Added routing metadata counts toward the encoded frame cap. Compression is disabled.
The shared WebSocket transport accepts at most 1 MiB. The only preexisting WS route,
`/v1/sync/events`, separately retains its previous incoming byte cap before any
parsing; its three-field outgoing hint format is unchanged.

Native clients send no Origin. Browser handshakes allow only the configured public
web origin, configured CORS origins, `tauri://localhost` and
`http://tauri.localhost`. Credentials remain in the Authorization header.

Routing is process-local. Run one relay API process, or ensure both endpoints of a
host reach the same process. A multi-instance service needs coordinated live
routing before removing this constraint; database host rows alone are insufficient.
No command persistence is an acceptable substitute for live routing.

## Disposable client integration fixture

```sh
node --import tsx server/test/fixtures/agent-relay-server.ts
# http://127.0.0.1:4311
```

The fixture binds only to literal loopback, uses an in-memory database, prints its
disposable account credentials and erases data on exit. Sign in from isolated
native clients; no real account or provider credentials are needed. `PORT` overrides
the default. Keep loopback HTTP restricted to local test clients; remote deployments
use HTTPS/WSS. The fixture must not be deployed.

Focused tests cover real two-client socket routing, owner and account boundaries,
replaced/revoked hosts, malformed/oversized/spoofed frames and old sync limits.
Hub boundary tests cover rate/backpressure, idle revocation/database failure,
heartbeat, pending authorization, final encoded sizes and shutdown. No UI changed.

## Capability and storage

Self-hosted relay is free and requires no licence. Email-verification policy still
applies. `AGENT_RELAY_HOST_LIMIT` defaults to 3 and accepts 1 to 100 (values are
clamped). Migration `003_agent_relay_hosts` stores only owner/account IDs, client
and routing IDs, label and creation time. Foreign keys delete registrations with
the account or device. Online state is live memory, never a database flag.
