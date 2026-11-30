-- Migration v6: Autonomous Legal Watchdog & AI Diff Engine
-- Bảng danh bạ các văn bản pháp lý đang được hệ thống theo dõi định kỳ
CREATE TABLE IF NOT EXISTS legal_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL, -- vd: 45/2019/QH14
    title TEXT NOT NULL,
    document_type VARCHAR(50) NOT NULL DEFAULT 'law', -- law, decree, circular
    issued_by VARCHAR(100) NOT NULL, -- Quốc hội, Chính phủ, Bộ LĐTBXH
    issued_date DATE,
    effective_date DATE,
    source_url TEXT NOT NULL,
    current_status VARCHAR(50) NOT NULL DEFAULT 'active', -- active, amending, superseded, repealed
    last_scanned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Bảng lưu lịch sử các lần chạy quét tự động (Cronjob / Manual trigger)
CREATE TABLE IF NOT EXISTS legal_crawl_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    triggered_by VARCHAR(50) NOT NULL DEFAULT 'cronjob', -- cronjob, manual_admin
    user_id UUID REFERENCES users(id),
    status VARCHAR(50) NOT NULL DEFAULT 'running', -- running, completed, changes_detected, failed
    sources_checked INT NOT NULL DEFAULT 0,
    changes_found INT NOT NULL DEFAULT 0,
    summary TEXT,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

-- Bảng lưu trữ đề xuất thay đổi luật do AI phân tích và đối chiếu (AI Legal Diff)
CREATE TABLE IF NOT EXISTS legal_change_proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID REFERENCES legal_crawl_jobs(id) ON DELETE SET NULL,
    source_code VARCHAR(50) NOT NULL,
    detected_title TEXT NOT NULL,
    detected_source_url TEXT,
    affected_article VARCHAR(100) NOT NULL,
    current_rule_summary TEXT NOT NULL,
    proposed_new_rule TEXT NOT NULL,
    ai_analysis TEXT NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'medium', -- high, medium, low
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, applied, dismissed
    applied_by UUID REFERENCES users(id),
    applied_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Seed các văn bản pháp luật gốc đang theo dõi
INSERT INTO legal_sources (code, title, document_type, issued_by, issued_date, effective_date, source_url, current_status)
VALUES
('45/2019/QH14', 'Bộ luật Lao động 2019', 'law', 'Quốc hội', '2019-11-20', '2021-01-01', 'https://vbpl.vn/tw/Pages/vbpq-toanvan.aspx?ItemID=140131', 'active'),
('145/2020/NĐ-CP', 'Nghị định quy định chi tiết và hướng dẫn thi hành một số điều của Bộ luật Lao động về điều kiện lao động và quan hệ lao động', 'decree', 'Chính phủ', '2020-12-14', '2021-02-01', 'https://vbpl.vn/tw/Pages/vbpq-toanvan.aspx?ItemID=145952', 'active'),
('38/2022/NĐ-CP', 'Nghị định quy định mức lương tối thiểu đối với người lao động làm việc theo hợp đồng lao động', 'decree', 'Chính phủ', '2022-06-12', '2022-07-01', 'https://vbpl.vn/tw/Pages/vbpq-toanvan.aspx?ItemID=154388', 'active'),
('74/2024/NĐ-CP', 'Nghị định quy định mức lương tối thiểu đối với người lao động làm việc theo hợp đồng lao động (mới nhất)', 'decree', 'Chính phủ', '2024-06-30', '2024-07-01', 'https://vbpl.vn/tw/Pages/vbpq-toanvan.aspx?ItemID=168230', 'active'),
('91/2025/QH15', 'Luật Bảo vệ dữ liệu cá nhân', 'law', 'Quốc hội', '2025-06-25', '2026-01-01', 'https://vbpl.vn/tw/Pages/vbpq-timkiem.aspx?Keyword=91/2025/QH15', 'active')
ON CONFLICT (code) DO NOTHING;
