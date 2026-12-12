# Application database secrets

`make provision-app APP=my-agent` creates `my-agent.env` here with mode `600`.
These files are ignored by Git and provide stable credentials for idempotent
database provisioning. Never commit or share their contents.
