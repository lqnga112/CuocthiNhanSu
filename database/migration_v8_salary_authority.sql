-- Existing salary proposals that were waiting for HR now return to the director.
-- The director's next approval applies the salary and completes the request.
UPDATE approval_requests
SET required_approver_role = 'director', workflow_stage = 'director_approval'
WHERE request_type = 'salary_proposal'
  AND status = 'pending'
  AND workflow_stage = 'hr_confirm';
