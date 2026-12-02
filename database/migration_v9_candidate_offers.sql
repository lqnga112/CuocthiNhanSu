-- Run after V8. Existing tokens remain readable, but new links require an approved offer.
CREATE TABLE IF NOT EXISTS candidate_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    department_id UUID NOT NULL REFERENCES departments(id),
    position_id UUID NOT NULL REFERENCES positions(id),
    proposed_salary NUMERIC(15, 2) NOT NULL CHECK (proposed_salary > 0),
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'returned', 'approved', 'rejected')),
    created_by UUID NOT NULL REFERENCES users(id),
    decided_by UUID REFERENCES users(id),
    decided_at TIMESTAMPTZ,
    feedback_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_candidate_offers_open_email ON candidate_offers (lower(email))
WHERE status IN ('pending', 'returned', 'approved');
ALTER TABLE onboarding_tokens ADD COLUMN IF NOT EXISTS offer_id UUID REFERENCES candidate_offers(id);
CREATE INDEX IF NOT EXISTS idx_onboarding_tokens_offer_id ON onboarding_tokens (offer_id);
