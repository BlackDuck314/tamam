# services/composer

S1-12 composer + scheduling assistant: `RecipientDirectory` (brain picker port, FAKE over fixture v1 until S1-07),
`Drafter` (STUB until the Composer worker / model gateway), free/busy slot finder, the service that runs
policy → approval → fixed-control sign-off → Actor → Verifier for `mail.send` and `calendar.create_event`, and a
sandbox HTTP API on TotulSim used by the web E2E. Not the production api (S1-08).
