"""End-to-end pytest suite for SATUKOTA AI Auth + RBAC (2 Peran) + 0/5 Bidirectional Sync."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def _login(client: TestClient, username: str, password: str = "makassar2026") -> dict[str, str]:
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, f"Login failed for {username}: {r.text}"
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_full_devfest_makassar_auth_and_demo_flow():
    with TestClient(app) as client:
        # 0. Verify Auth & Public Endpoints
        assert client.get("/api/health").status_code == 200
        r_demo_acc = client.get("/api/auth/demo-accounts")
        assert r_demo_acc.status_code == 200
        assert len(r_demo_acc.json()) == 6

        # Unauthenticated request must be 401
        assert client.get("/api/dashboard/overview").status_code == 401
        assert client.get("/api/verval/records?agency=ALL").status_code == 401
        assert client.post("/api/demo/reset").status_code == 401

        # Wrong password must be 401
        assert (
            client.post("/api/auth/login", json={"username": "walidata", "password": "wrongpassword"}).status_code
            == 401
        )

        # Login as WALIDATA & reset to clean 0/5 empty state
        walidata_hdr = _login(client, "walidata")
        me_w = client.get("/api/auth/me", headers=walidata_hdr)
        assert me_w.status_code == 200
        assert me_w.json()["role"] == "WALIDATA"
        assert me_w.json()["permissions"]["can_reveal_pii"] is True

        r_reset = client.post("/api/demo/reset", headers=walidata_hdr)
        assert r_reset.status_code == 200
        assert r_reset.json()["mode"] == "empty"

        # Wrong password after reset must be 401 and recorded in AuditLog
        assert (
            client.post("/api/auth/login", json={"username": "walidata", "password": "wrongpassword"}).status_code
            == 401
        )

        # 1. Verify clean 0/5 state
        ov = client.get("/api/dashboard/overview", headers=walidata_hdr).json()
        assert ov["kpis"]["connected_agencies"] == 0
        assert ov["kpis"]["total_agencies"] == 5
        assert ov["kpis"]["total_canonical_records"] == 0
        assert all(p["risk_level"] == "BELUM" for p in ov["kecamatan_profiles"])

        for view_code in ("ALL", "WILAYAH", "DISDUKCAPIL", "DINSOS", "DINKES", "PU", "DLH"):
            r_vv = client.get(f"/api/verval/records?agency={view_code}", headers=walidata_hdr)
            assert r_vv.status_code == 200
            assert r_vv.json()["sync_status"] == "PENDING_SYNC"
            assert len(r_vv.json()["records"]) == 0

        # 2. Test OPD_OPERATOR RBAC isolation: login as opd.dinsos
        dinsos_hdr = _login(client, "opd.dinsos")
        me_ds = client.get("/api/auth/me", headers=dinsos_hdr).json()
        assert me_ds["role"] == "OPD_OPERATOR"
        assert me_ds["agency_code"] == "DINSOS"
        assert me_ds["permissions"]["can_reveal_pii"] is False
        assert me_ds["permissions"]["can_reset_demo"] is False

        # opd.dinsos MUST be forbidden (403) from other OPDs, revealing PII, MCP, Audit Logs, and Reset Demo
        assert client.post("/api/ingestion/preview-sample/PU", headers=dinsos_hdr).status_code == 403
        assert client.get("/api/samples/PU/download", headers=dinsos_hdr).status_code == 403
        assert client.get("/api/verval/records?agency=PU", headers=dinsos_hdr).status_code == 403
        assert client.get("/api/verval/records?agency=ALL&reveal_pii=true", headers=dinsos_hdr).status_code == 403
        assert client.get("/api/mcp/tools", headers=dinsos_hdr).status_code == 403
        assert client.get("/api/governance/audit-logs", headers=dinsos_hdr).status_code == 403
        assert client.post("/api/demo/reset", headers=dinsos_hdr).status_code == 403

        # 3. opd.dinsos uploads its OWN dataset (DINSOS, 55 rows) -> 4 internal duplicates detected
        r_prev_soc = client.post("/api/ingestion/preview-sample/DINSOS", headers=dinsos_hdr)
        assert r_prev_soc.status_code == 200
        prev_soc = r_prev_soc.json()
        assert prev_soc["row_count"] == 55
        soc_mapping = {item["source_column"]: item["target_field"] for item in prev_soc["suggested_mappings"]}
        assert soc_mapping["domisili_kec"] == "kecamatan"
        assert soc_mapping["nik_terdaftar"] == "entity_id"
        assert soc_mapping["nama_kepala_kk"] == "entity_name"

        r_commit_soc = client.post(
            "/api/ingestion/commit",
            headers=dinsos_hdr,
            json={
                "agency_code": "DINSOS",
                "filename": prev_soc["filename"],
                "mapping": soc_mapping,
                "rows": prev_soc["all_rows"],
            },
        )
        assert r_commit_soc.status_code == 200
        res_soc = r_commit_soc.json()
        assert res_soc["mapped_row_count"] == 55
        assert res_soc["conflicts_created"] == 4

        vv_dinsos_only = client.get("/api/verval/records?agency=ALL", headers=dinsos_hdr).json()
        assert len(vv_dinsos_only["records"]) == 55
        assert any(r["verdict"] == "DUPLIKAT" for r in vv_dinsos_only["records"])
        assert any(r["verdict"] == "MENUNGGU_CAPIL" for r in vv_dinsos_only["records"])
        assert "******" in vv_dinsos_only["records"][0]["entity_id"]

        # Logout opd.dinsos
        assert client.post("/api/auth/logout", headers=dinsos_hdr).status_code == 200

        # 4. Login as opd.capil & upload DISDUKCAPIL (50 rows) -> triggers 10 bidirectional mismatches!
        capil_hdr = _login(client, "opd.capil")
        assert client.get("/api/verval/records?agency=DISDUKCAPIL&reveal_pii=true", headers=capil_hdr).status_code == 403

        r_prev_cap = client.post("/api/ingestion/preview-sample/DISDUKCAPIL", headers=capil_hdr)
        assert r_prev_cap.status_code == 200
        prev_cap = r_prev_cap.json()
        cap_mapping = {item["source_column"]: item["target_field"] for item in prev_cap["suggested_mappings"]}
        r_commit_cap = client.post(
            "/api/ingestion/commit",
            headers=capil_hdr,
            json={
                "agency_code": "DISDUKCAPIL",
                "filename": prev_cap["filename"],
                "mapping": cap_mapping,
                "rows": prev_cap["all_rows"],
            },
        )
        assert r_commit_cap.status_code == 200
        assert r_commit_cap.json()["mapped_row_count"] == 50
        assert r_commit_cap.json()["conflicts_created"] == 10

        # 5. WALIDATA verifies PII reveal (audited!), checks 14 conflicts, and resolves 1
        r_vv_capil = client.get(
            "/api/verval/records?agency=DISDUKCAPIL&reveal_pii=true", headers=walidata_hdr
        )
        assert r_vv_capil.status_code == 200
        assert r_vv_capil.json()["pii_masked"] is False
        assert "******" not in r_vv_capil.json()["records"][0]["entity_id"]

        conflicts = client.get("/api/conflicts?status=OPEN", headers=walidata_hdr).json()
        mismatch_conflicts = [c for c in conflicts if c["conflict_type"] == "STATUS_MISMATCH"]
        dup_conflicts = [c for c in conflicts if c["conflict_type"] == "ENTITY_DUPLICATE"]
        assert len(mismatch_conflicts) == 10
        assert len(dup_conflicts) == 4

        first_id = mismatch_conflicts[0]["id"]
        # opd.pu MUST be forbidden (403) from resolving a DINSOS/DISDUKCAPIL conflict
        pu_hdr = _login(client, "opd.pu")
        assert (
            client.patch(
                f"/api/conflicts/{first_id}",
                headers=pu_hdr,
                json={"resolution_status": "VERIFIED_SYNCED", "steward_note": "Unauthorized"},
            ).status_code
            == 403
        )

        # WALIDATA resolves the conflict
        r_res = client.patch(
            f"/api/conflicts/{first_id}",
            headers=walidata_hdr,
            json={
                "resolution_status": "VERIFIED_SYNCED",
                "steward_note": "Diverifikasi bersama Disdukcapil, bantuan dinonaktifkan dari DTSEN.",
            },
        )
        assert r_res.status_code == 200
        assert r_res.json()["resolution_status"] == "VERIFIED_SYNCED"

        # 6. Upload DINKES (45), PU (40), DLH (35) as WALIDATA -> 5/5 = 225 records
        for ag_code, expected_rows in (("DINKES", 45), ("PU", 40), ("DLH", 35)):
            rp = client.post(f"/api/ingestion/preview-sample/{ag_code}", headers=walidata_hdr)
            assert rp.status_code == 200
            prev = rp.json()
            assert prev["row_count"] == expected_rows
            mp = {item["source_column"]: item["target_field"] for item in prev["suggested_mappings"]}
            rc = client.post(
                "/api/ingestion/commit",
                headers=walidata_hdr,
                json={
                    "agency_code": ag_code,
                    "filename": prev["filename"],
                    "mapping": mp,
                    "rows": prev["all_rows"],
                },
            )
            assert rc.status_code == 200
            assert rc.json()["mapped_row_count"] == expected_rows

        ov_full = client.get("/api/dashboard/overview", headers=walidata_hdr).json()
        assert ov_full["kpis"]["connected_agencies"] == 5
        assert ov_full["kpis"]["total_canonical_records"] == 225

        # Verify opd.pu can read WILAYAH and PU views
        assert client.get("/api/verval/records?agency=WILAYAH", headers=pu_hdr).status_code == 200
        pu_view = client.get("/api/verval/records?agency=PU", headers=pu_hdr).json()
        assert len(pu_view["records"]) == 40
        assert not pu_view["records"][0]["entity_name"].startswith("Entitas PU")

        # 7. Verify AI metrics, Semantic Search, UU PDP Gateway, MCP Tools, Policy Briefing, & Audit Trail
        r_met = client.get("/api/ai/metrics", headers=walidata_hdr)
        assert r_met.status_code == 200
        assert r_met.json()["metrics"]["schema_mapping_accuracy"] >= 0.85

        r_search = client.post(
            "/api/analytics/search",
            headers=walidata_hdr,
            json={"query": "kecamatan dengan drainase tersumbat, sampah overkapasitas, dan kasus DBD tinggi", "top_k": 5},
        )
        assert r_search.status_code == 200

        r_ex_ok = client.post(
            "/api/governance/exchange",
            headers=walidata_hdr,
            json={"consumer_agency": "DINSOS", "provider_agency": "DISDUKCAPIL", "limit": 5},
        )
        assert r_ex_ok.status_code == 200
        assert r_ex_ok.json()["allowed"] is True
        assert "******" in r_ex_ok.json()["records"][0]["entity_id"]

        r_ex_deny = client.post(
            "/api/governance/exchange",
            headers=walidata_hdr,
            json={"consumer_agency": "PU", "provider_agency": "DINSOS", "limit": 5},
        )
        assert r_ex_deny.status_code == 200
        assert r_ex_deny.json()["allowed"] is False

        r_manifest = client.get("/api/mcp/tools", headers=walidata_hdr)
        assert r_manifest.status_code == 200
        assert len(r_manifest.json()["tools"]) == 10

        r_mcp_kec = client.post(
            "/api/mcp/call",
            headers=walidata_hdr,
            json={"tool_name": "get_kecamatan_360", "arguments": {"kecamatan": "Manggalaa"}, "caller": "PYTEST_MCP"},
        )
        assert r_mcp_kec.status_code == 200
        assert r_mcp_kec.json()["result"]["profile_360"]["kecamatan_name"] == "Manggala"

        r_brief = client.post("/api/ai/policy-briefing?tahun=2026", headers=walidata_hdr)
        assert r_brief.status_code == 200
        assert "Makassar" in r_brief.json()["briefing_markdown"]

        logs = client.get("/api/governance/audit-logs?limit=40", headers=walidata_hdr).json()
        action_types = {l["action_type"] for l in logs}
        assert "USER_LOGIN" in action_types
        assert "USER_LOGIN_FAILED" in action_types
        assert "USER_LOGOUT" in action_types
        assert "PII_REVEAL" in action_types
        assert "OPD_DATA_SYNC" in action_types
        assert "CONFLICT_RESOLUTION" in action_types
        assert "API_EXCHANGE_READ" in action_types
        assert "API_EXCHANGE_DENIED" in action_types
        # Confirm real username recorded in audit trail!
        assert any("opd.dinsos" in l["actor_role"] for l in logs)
        assert any("walidata" in l["actor_role"] for l in logs)

        # 8. Reset demo back to clean 0/5 and verify accounts survive reset!
        assert client.post("/api/demo/reset", headers=walidata_hdr).status_code == 200
        assert client.get("/api/dashboard/overview", headers=walidata_hdr).json()["kpis"]["connected_agencies"] == 0
        assert len(client.get("/api/auth/demo-accounts").json()) == 6
