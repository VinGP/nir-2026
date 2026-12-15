CREATE TABLE IF NOT EXISTS participants (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    token_hash text UNIQUE NOT NULL,
    variant text NOT NULL CHECK (variant IN ('A','B','C','D')),
    first text NOT NULL CHECK (first IN ('appointment','request')),
    task_set smallint NOT NULL CHECK (task_set BETWEEN 0 AND 3),
    age text NOT NULL,
    sex text NOT NULL,
    experience text NOT NULL,
    device text NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS attempts (
    participant_id bigint REFERENCES participants(id),
    position smallint CHECK (position IN (0,1)),
    scenario text NOT NULL CHECK (scenario IN ('appointment','request')),
    outcome text NOT NULL CHECK (outcome IN ('success','incorrect','skipped')),
    duration_ms integer NOT NULL CHECK (duration_ms >= 0),
    errors integer NOT NULL CHECK (errors >= 0),
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (participant_id, position)
);
