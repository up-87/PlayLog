CREATE TABLE users (
    id UUID PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    -- Only the built-in administrator has none, until the first visit sets it with the password.
    email VARCHAR(255) UNIQUE,
    -- Empty only for the built-in administrator until the first visit sets it.
    password_hash VARCHAR(255),
    birth_date DATE,
    gender VARCHAR(50) NOT NULL DEFAULT 'UNSPECIFIED',
    -- Optional ISO 3166 code: the country the user lives in.
    country VARCHAR(2),
    session_version INTEGER NOT NULL DEFAULT 0,
    role VARCHAR(16) NOT NULL DEFAULT 'USER',
    -- The language chosen in PlayLog, for emails others cause to be sent to the account.
    language VARCHAR(3) NOT NULL DEFAULT 'en',
    -- The version of the terms of service (its date, YYYY-MM-DD) whose notice the owner closed.
    terms_notice_dismissed VARCHAR(10),
    -- When the owner last signed in with username or address and password.
    last_login_at TIMESTAMP WITH TIME ZONE,
    -- Set once the owner confirmed the email address; until then the account cannot sign in.
    email_verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_user_gender CHECK (gender IN ('UNSPECIFIED', 'MALE', 'FEMALE', 'DIVERSE')),
    CONSTRAINT chk_user_role CHECK (role IN ('USER', 'MODERATOR', 'ADMIN')),
    -- Any language PlayLog speaks: those it brings and those added in its translations folder.
    CONSTRAINT chk_user_language CHECK (language ~ '^[a-z]{2,3}$'),
    CONSTRAINT chk_user_credentials CHECK (
        (email IS NOT NULL AND password_hash IS NOT NULL) OR (role = 'ADMIN' AND email IS NULL AND password_hash IS NULL)
    )
);

-- The administrator exists from the start, without a password or email address: the first visit to
-- PlayLog sets both, and until then nothing else is possible. The address is confirmed like a new
-- account's before the administrator can sign in.
/* [jooq ignore start] */
INSERT INTO users(id, username, email, password_hash, role, email_verified_at, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-000000000001', 'admin', NULL, NULL, 'ADMIN', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
/* [jooq ignore stop] */

-- A session's refresh tokens: each works once and is followed by the next of its family. One that
-- comes back after it was used has been copied, so its whole family goes.
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- The session the token belongs to, from signing in to signing out.
    family_id UUID NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    -- When the token was exchanged for the next one; empty while it is the session's current one.
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- The pending email confirmation of a new account, or of the new address of a confirmed one, and
-- the pending reset of a forgotten password, one of each per account. The code goes out by email
-- (or, in development while mail is switched off, is shown on screen) and is stored only as a hash; it expires and
-- allows a few attempts.
CREATE TABLE email_verifications (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- What the code confirms: EMAIL for an address, PASSWORD_RESET for setting a new password.
    purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('EMAIL', 'PASSWORD_RESET')),
    code_hash VARCHAR(255) NOT NULL,
    -- The address that replaces the account's once confirmed; empty while a new account confirms its first.
    new_email VARCHAR(255),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, purpose)
);

-- Who runs this installation, as the legal notice and the privacy policy name it; the administrator
-- fills it in. There is one row at most.
CREATE TABLE legal_notice (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    operator_name VARCHAR(200) NOT NULL,
    -- The postal address, one line each for street, town and country.
    address VARCHAR(500) NOT NULL,
    contact_email VARCHAR(255) NOT NULL,
    -- Who hosts the server, with their address.
    hosting_provider VARCHAR(500) NOT NULL,
    -- Who sends PlayLog's emails, with their address; empty while mail is switched off.
    mail_provider VARCHAR(500) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- The published versions of the terms of service, each named by the date it comes into force: from
-- midnight of that day in the server's time zone. A version holds only its text per language and
-- its date; must_accept asks every account to accept it before going on.
CREATE TABLE terms_versions (
    version VARCHAR(10) PRIMARY KEY,
    must_accept BOOLEAN NOT NULL,
    published_at TIMESTAMP WITH TIME ZONE NOT NULL,
    published_by UUID REFERENCES users(id) ON DELETE SET NULL,
    -- When the accounts were told of the version; empty while they were not.
    announced_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT chk_terms_version CHECK (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
);

-- A version's text in a language, frozen when it was published or the language was added: it never changes.
CREATE TABLE terms_texts (
    version VARCHAR(10) NOT NULL REFERENCES terms_versions(version) ON DELETE CASCADE,
    language VARCHAR(3) NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (version, language)
);

-- Which versions of the terms an account accepted, when, and in which language it read them.
CREATE TABLE terms_acceptances (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    version VARCHAR(10) NOT NULL REFERENCES terms_versions(version) ON DELETE CASCADE,
    accepted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    language VARCHAR(3) NOT NULL,
    PRIMARY KEY (user_id, version)
);

CREATE INDEX idx_terms_acceptances_version ON terms_acceptances(version);

-- What an account is told in the bell menu, until it throws it away. A version of the terms withdrawn
-- before it came into force tells those who accepted it its date.
CREATE TABLE notifications (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(32) NOT NULL,
    -- What it is about, e.g. the date of a withdrawn version of the terms.
    subject VARCHAR(600),
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_notification_type CHECK (type IN ('TERMS_WITHDRAWN')),
    CONSTRAINT chk_notification_details CHECK (
        type = 'TERMS_WITHDRAWN' AND subject ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    )
);

CREATE INDEX idx_notifications_user_created ON notifications(user_id, created_at DESC);

-- What the administrator set up in the settings: sending emails (MAIL), as one JSON document.
-- Until it is saved, config/playlog.yml counts for it.
CREATE TABLE installation_settings (
    name VARCHAR(32) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT chk_installation_settings_name CHECK (name IN ('MAIL'))
);

-- Addresses that cannot register or be changed to; * and ? are wildcards. Existing accounts stay
-- as they are.
CREATE TABLE email_blocks (
    id UUID PRIMARY KEY,
    pattern VARCHAR(255) NOT NULL UNIQUE,
    note VARCHAR(500),
    expires_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- What happened to PlayLog's accounts and blocked addresses, for the administrator and the
-- moderators. Names are copies; a deleted account's entries lose them. Entries are deleted after
-- a while.
CREATE TABLE activity_log (
    id UUID PRIMARY KEY,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_name VARCHAR(50),
    action VARCHAR(32) NOT NULL,
    target_type VARCHAR(16) NOT NULL,
    target_id UUID,
    target_label VARCHAR(600),
    detail VARCHAR(600),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_activity_log_created ON activity_log(created_at DESC);

-- ================================================================================================
-- The federation: the Log apps of the same operator share their accounts (see "Federation" in the
-- README). Each other app is a member, named as it signs (MediaLog, PlaceLog, PlayLog).
-- ================================================================================================

-- What this app still has to tell each member, in order; an event is gone once that member took it.
CREATE TABLE peer_outbox (
    seq BIGSERIAL PRIMARY KEY,
    member VARCHAR(32) NOT NULL,
    type VARCHAR(32) NOT NULL,
    -- The account the event is about; the same id in every member.
    account_id UUID NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_peer_outbox_member ON peer_outbox(member, seq);

-- The last event taken from each member, so one delivered again changes nothing. Its numbers count
-- within one start of that member (the epoch): after a backup came back they may be lower.
CREATE TABLE peer_inbox (
    member VARCHAR(32) PRIMARY KEY,
    last_epoch UUID NOT NULL,
    last_seq BIGINT NOT NULL
);

-- The usernames the members' accounts hold: a name belongs to the same person in every app.
CREATE TABLE peer_usernames (
    member VARCHAR(32) NOT NULL,
    -- The name in lower case, as names are compared.
    username_key VARCHAR(50) NOT NULL,
    username VARCHAR(50) NOT NULL,
    account_id UUID NOT NULL,
    PRIMARY KEY (member, username_key)
);

CREATE INDEX idx_peer_usernames_key ON peer_usernames(username_key);

-- An account as it is kept in each member, with the same id there, and how far each of its fields
-- has been changed between the two: the later version wins, and when both changed one at once, the
-- app the account began in.
CREATE TABLE account_links (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member VARCHAR(32) NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_here BOOLEAN NOT NULL,
    field_versions JSONB NOT NULL DEFAULT '{}',
    linked_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (user_id, member),
    CONSTRAINT chk_account_link_status CHECK (status IN ('PENDING', 'ACTIVE', 'EMAIL_TAKEN', 'USERNAME_TAKEN', 'FAILED'))
);

-- Accounts deleted here or in a member: no member brings them back.
CREATE TABLE deleted_accounts (
    id UUID PRIMARY KEY,
    deleted_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- The sessions of the federation this app issued (LogLib's SsoSessions): one sign-in for every app
-- under the same domain. Only the secret's hash is kept; the id is the refresh family in every app.
CREATE TABLE sso_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_sso_sessions_user ON sso_sessions(user_id);
