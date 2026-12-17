import React, { useEffect, useState } from "react";
import { User2, X } from "lucide-react";
import { customerApi } from "../api/axios";
import UserAvatar, { type AgentStackPerson } from "./UserAvatar";
import { useNavigate } from "react-router-dom";
import { fmtDayMonth, isNotCollected } from "../utils/followUp";
import { localDateStr } from "../utils/timeSlots";



interface BookingEditDrawerProps {
    open: boolean;
    onClose: () => void;
    bookingId: string | null;
    refId: string | null;
    currentStatus?: string;
    onSuccess?: () => void;
    agentList?: any[];
    /** Everyone on the booking with creator/current markers (API `team`); preferred over agentList. */
    team?: AgentStackPerson[] | null;
    /** Booking's follow-up date / visit date ("YYYY-MM-DD"), for the Change Follow-up Date action. */
    followUpDate?: string | null;
    scheduledDate?: string | null;
}

const FOLLOW_UP_ACTION = { value: "update_follow_up", label: "Change Follow-up Date" };

const ACTIONS = [
    { value: "update_status", label: "Update Status" },
    { value: "update_agent", label: "Update Agent" },
    { value: "update_payment", label: "Update Payment Status" },
    // { value: "update_schedule", label: "Reschedule" },
    { value: "upload_document", label: "Upload Document" },
    { value: "add_remark", label: "Add Remark" },
];

export default function BookingEditDrawer({
    open,
    onClose,
    bookingId,
    refId,
    currentStatus,
    onSuccess,
    agentList,
    team,
    followUpDate,
    scheduledDate,
}: BookingEditDrawerProps) {
    const [actionType, setActionType] = useState("");
    const [remarks, setRemarks] = useState("");
    const [status, setStatus] = useState(currentStatus || "");
    const [paymentMethod, setPaymentMethod] = useState("");
    const [newDate, setNewDate] = useState("");
    const [newTime, setNewTime] = useState("");
    const [docName, setDocName] = useState("");
    const [docType, setDocType] = useState("other");
    const [file, setFile] = useState<File | null>(null);
    const [paymentProof, setPaymentProof] = useState<File | null>(null);
    const [newFollowUp, setNewFollowUp] = useState("");
    const [followUpError, setFollowUpError] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const [agentSearch, setAgentSearch] = useState("");
    const [agentResults, setAgentResults] = useState<any[]>([]);
    const [selectedAgent, setSelectedAgent] = useState<any>(null);
    const [searchingAgent, setSearchingAgent] = useState(false);
    const todayStr = localDateStr();
    const visitPassed = !!scheduledDate && scheduledDate < todayStr;
    const isSubmitDisabled =
        loading ||
        !actionType ||
        !remarks.trim() ||
        (actionType === "update_status" && !status) ||
        (actionType === "update_agent" && !selectedAgent) ||
        (actionType === "update_follow_up" && (visitPassed || !newFollowUp));
    const resetDrawerState = () => {
        setActionType("");
        setRemarks("");
        setStatus(currentStatus || "");
        setPaymentMethod("");
        setNewDate("");
        setNewTime("");
        setDocName("");
        setDocType("other");
        setFile(null);
        setPaymentProof(null);
        setNewFollowUp("");
        setFollowUpError("");

        setAgentSearch("");
        setAgentResults([]);
        setSelectedAgent(null);

        setError("");
    };

    const navigate = useNavigate();

    useEffect(() => {
        if (!agentSearch) {
            setAgentResults([]);
            return;
        }

        const t = setTimeout(async () => {
            setSearchingAgent(true);
            try {
                const res = await customerApi.get("/crm/users/", {
                    params: {
                        search: agentSearch,
                        staff: true, // ✅ only agents/staff
                    },
                });
                setAgentResults(res.results || []);
            } catch (e) {
                console.error("Agent search failed", e);
            } finally {
                setSearchingAgent(false);
            }
        }, 300);

        return () => clearTimeout(t);
    }, [agentSearch]);


    if (!open || !bookingId) return null;



    // --------------------------------------------
    // SUBMIT HANDLER
    // --------------------------------------------
    const handleSubmit = async () => {
        if (!actionType) return setError("Select action type");
        if (!remarks.trim()) return setError("Remarks required");

        if (actionType === "update_follow_up") {
            if (visitPassed) return setError("Visit date has passed — reschedule first.");
            if (!newFollowUp) return setError("Select a follow-up date");
        }

        setLoading(true);
        setError("");
        setFollowUpError("");

        try {
            // Upload document
            if (actionType === "upload_document") {
                if (!file) return setError("Select file");

                const fd = new FormData();
                fd.append("booking", bookingId);
                fd.append("name", docName);
                fd.append("doc_type", docType);
                fd.append("file", file);

                await customerApi.post("/booking-documents/", fd, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
            }

            // Update payment (cash)
            else if (actionType === "update_payment" && (paymentMethod === "cash" || paymentMethod === "upi")) {
                const fd = new FormData();
                fd.append("action_type", "update_payment");
                fd.append("payment_method", paymentMethod);
                fd.append("remarks", remarks);
                fd.append("payment_status", "success");
                if (paymentProof) fd.append("file", paymentProof);

                await customerApi.patch(`/bookings/${bookingId}/`, fd, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
            }

            // Normal JSON PATCH
            else {
                const payload: any = { action_type: actionType, remarks };

                if (actionType === "update_status") payload.status = status;
                if (actionType === "update_follow_up") payload.follow_up_date = newFollowUp;
                if (actionType === "update_schedule") {
                    payload.scheduled_date = newDate;
                    payload.scheduled_time_slot = newTime;
                }
                if (actionType === "update_agent") {
                    if (!selectedAgent) {
                        alert("Please select an agent");
                        return;
                    }
                    payload.assigned_users = [selectedAgent.id]

                }

                if (actionType === "update_payment" && paymentMethod !== "cash") {
                    payload.payment_method = paymentMethod;
                }

                await customerApi.patch(`/bookings/${bookingId}/`, payload);
            }
            resetDrawerState();
            onSuccess?.();
            onClose();
        } catch (err: any) {
            const fu = err?.response?.status === 400 ? err?.response?.data?.follow_up_date : undefined;
            if (actionType === "update_follow_up" && fu) {
                setFollowUpError(Array.isArray(fu) ? fu.join(" ") : String(fu));
            } else {
                setError(err?.serverMessage || "Update failed");
            }
        } finally {
            setLoading(false);
        }
    };

    const allowed_fulledit = () => {
        const user = localStorage.getItem('user')

        if (user) {
            const parsed = JSON.parse(user);
            if (parsed?.role?.name == 'Admin') {
                return true
            }
            else if (['open', 'verified'].includes(String(currentStatus))) {
                return true
            }
            else false
        }
        return false
    }

    // "Change Follow-up Date" goes wherever "Add Remark" is offered (just before it),
    // only while the sample isn't collected yet (follow-up = pre-visit call).
    const getActionOptions = () =>
        getBaseActionOptions().flatMap((a) =>
            a.value === "add_remark" && isNotCollected(currentStatus) ? [FOLLOW_UP_ACTION, a] : [a]
        );

    const getBaseActionOptions = () => {
        const user = localStorage.getItem('user')

        if (user) {
            const parsed = JSON.parse(user);
            console.log(parsed?.role?.name)
            if (parsed?.role?.name == 'Admin') {
                return [
                    { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    { value: "update_payment", label: "Update Payment Status" },
                    // { value: "update_schedule", label: "Reschedule" },
                    { value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ];
            }
            else if (currentStatus == 'open') return [
                { value: "update_status", label: "Update Status" },
                { value: "update_agent", label: "Update Agent" },
                { value: "add_remark", label: "Add Remark" },
            ]
            else if (currentStatus == 'rescheduled') return [
                { value: "update_status", label: "Update Status" },
                { value: "update_agent", label: "Update Agent" },
                { value: "add_remark", label: "Add Remark" },
            ]
            else if (currentStatus == 'verified') {
                if (!['Verifier'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'root_manager') {
                if (!['Root Manager'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'phlebo') {
                if (!['Root Manager', 'Phlebo'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }

            else if (currentStatus == 'sample_collected') {
                if (!['Phlebo', 'Root Manager', 'Verifier','Report Uploader'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    // { value: "update_status", label: "Update Status" },
                    // { value: "update_agent", label: "Update Agent" },
                    { value: "update_payment", label: "Update Payment Status" },
                    // { value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'payment_collected') {
                if (!['Report Uploader'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    { value: "update_status", label: "Update Status" },
                    // { value: "update_agent", label: "Update Agent" },
                    // { value: "update_payment", label: "Update Payment Status" },
                    { value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'report_uploaded') {
                if (!['Report Uploader'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    // { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    //{ value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'health_manager') {
                if (!['Health Manager'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    // { value: "update_status", label: "Update Status" },
                    { value: "update_agent", label: "Update Agent" },
                    //{ value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'dietitian') {
                if (!['Dietitian'].includes(parsed?.role?.name)) return [
                    { value: "add_remark", label: "Add Remark" },
                ]
                return [
                    { value: "update_status", label: "Update Status" },
                    // { value: "update_agent", label: "Update Agent" },
                    { value: "upload_document", label: "Upload Document" },
                    { value: "add_remark", label: "Add Remark" },
                ]
            }
            else if (currentStatus == 'completed') return [
                // { value: "update_agent", label: "Update Agent" },
                // { value: "upload_document", label: "Upload Document" },
                { value: "add_remark", label: "Add Remark" },
            ]
            else if (currentStatus == 'cancelled') return [
                { value: "update_status", label: "Update Status" },
                { value: "add_remark", label: "Add Remark" },
            ]
        }
        return []
    }

    const getStatusOptions = () => {
        const user = localStorage.getItem('user')

        if (user) {
            const parsed = JSON.parse(user);
            if (parsed?.role?.name == 'Admin') {
                return [
                    { value: "open", label: "Open" },
                    { value: "verified", label: "Verified" },
                    // { value: "operations", label: "Operations" },
                    // { value: "phlebo", label: "Phlebo" },
                    { value: "sample_collected", label: "Sample Collected" },
                    { value: "report_uploaded", label: "Report Uploaded" },
                    { value: "completed", label: "Completed" },
                    { value: "cancelled", label: "Cancelled" },
                ]
            }
            else if (currentStatus == 'open') {
                if (parsed?.role?.name == 'Verifier') return [
                    { value: "verified", label: "Verified" },
                    { value: "cancelled", label: "Cancelled" },
                ]

                return [
                    // { value: "verified", label: "Verified" },
                    { value: "cancelled", label: "Cancelled" },
                ]
            }
            else if (currentStatus == 'rescheduled') {
                if (parsed?.role?.name == 'Verifier') return [
                    { value: "verified", label: "Verified" },
                    { value: "cancelled", label: "Cancelled" },
                ]

                return [
                    // { value: "verified", label: "Verified" },
                    { value: "cancelled", label: "Cancelled" },
                ]
            }
            else if (currentStatus == 'verified') return [
                { value: "open", label: "Open" },
                // { value: "sample_collected", label: "Sample Collected" },
                { value: "cancelled", label: "Cancelled" },
            ]
            else if ((parsed?.role?.name == 'Phlebo'|| parsed?.role?.name == 'Root Manager') && currentStatus == 'root_manager') return [
                { value: "sample_collected", label: "Sample Collected" },
                { value: "cancelled", label: "Cancelled" },
            ]
            else if ((parsed?.role?.name == 'Phlebo'|| parsed?.role?.name == 'Root Manager') && currentStatus == 'phlebo') return [
                { value: "sample_collected", label: "Sample Collected" },
                { value: "cancelled", label: "Cancelled" },
            ]
            else if ((parsed?.role?.name == 'Phlebo'|| parsed?.role?.name == 'Root Manager') && currentStatus == 'sample_collected') return [
                { value: "completed", label: "Completed" },
                { value: "cancelled", label: "Cancelled" },
            ]
            else if (currentStatus == 'payment_collected') return [
                { value: "report_uploaded", label: "Report Uploaded" },
                // { value: "completed", label: "Completed" },
                // { value: "cancelled", label: "Cancelled" },
            ]
            else if (currentStatus == 'report_uploaded') return [
                { value: "completed", label: "Completed" },
                { value: "cancelled", label: "Cancelled" },
            ]
            else if (currentStatus == 'dietitian') return [
                { value: "completed", label: "Completed" },
                // { value: "cancelled", label: "Cancelled" },
            ]
            else if (currentStatus == 'cancelled') return [
                { value: "open", label: "Open" }
            ]
            else return []
        }
        return []
    }

    // --------------------------------------------
    // UI
    // --------------------------------------------
    return (
        <>
            {/* BACKDROP */}
            <div
                className={`fixed inset-0 bg-black/40 z-[60] transition-opacity ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
                    }`}
                onClick={onClose}
            />

            {/* DRAWER */}
            <aside
                className={`fixed top-0 right-0 h-full z-[70] bg-white shadow-xl flex flex-col 
        w-full sm:w-[420px] md:w-[520px]
        transform transition-transform duration-300
        ${open ? "translate-x-0" : "translate-x-full"}`}
            >
                {/* HEADER */}
                <div className="flex items-center justify-between p-4 border-b">
                    <div>
                        <div className="text-lg font-semibold">
                            Edit Booking — <span className="text-[#635bff]">{refId}</span>
                        </div>
                    </div>

                    <button onClick={onClose} className="p-2 rounded hover:bg-gray-100">
                        <X className="w-5 h-5 text-gray-600" />
                    </button>
                </div>

                {/* Update Full Details Button */}
                {/* <div className="p-4 border-b">
                    <button
                        disabled={!allowed_fulledit()}
                        onClick={() => navigate(`/bookings/${bookingId}/edit`)}
                        className={`px-4 py-2 rounded-md ${allowed_fulledit() ? "bg-[#635bff]" : "bg-gray-300"} text-white text-sm font-medium shadow hover:opacity-90`}
                    >
                        Update Full Details
                    </button>
                </div> */}

                {/* CONTENT */}
                <div className="flex-1 overflow-y-auto p-4">
                    {/* ACTION TYPE */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium mb-1">Action Type</label>
                        <select
                            value={actionType}
                            onChange={(e) => {
                                setActionType(e.target.value);
                                setError("");
                                setFollowUpError("");
                            }}
                            className="w-full border px-3 py-2 rounded"
                        >
                            <option value="">— Select —</option>
                            {getActionOptions().map((a) => (
                                <option key={a.value} value={a.value}>
                                    {a.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* ---------------------------------- */}
                    {/* DYNAMIC SECTIONS */}
                    {/* ---------------------------------- */}

                    {actionType === "update_status" && (
                        <div className="mb-4">
                            <label className="block text-sm font-medium mb-1">
                                New Status
                            </label>

                            <select
                                value={status ?? ""}
                                onChange={(e) => setStatus(e.target.value)}
                                className="w-full border px-3 py-2 rounded"
                            >
                                {/* ✅ BLANK PLACEHOLDER */}
                                <option value="" disabled>
                                    Select status
                                </option>

                                {getStatusOptions().map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}


                    {actionType === "update_agent" && (
                        <div className="mb-4 space-y-3">
                            <label className="block text-sm font-medium">
                                Assign Agent
                            </label>

                            {/* SEARCH INPUT */}
                            <div className="relative">
                                <input
                                    value={agentSearch}
                                    onChange={(e) => {
                                        setAgentSearch(e.target.value);
                                        setSelectedAgent(null);
                                    }}
                                    placeholder="Search agent by name or mobile"
                                    className="w-full border px-3 py-2 rounded"
                                />

                                {searchingAgent && (
                                    <div className="absolute right-3 top-2.5 text-xs text-gray-400">
                                        Searching…
                                    </div>
                                )}
                            </div>

                            {/* SEARCH RESULTS */}
                            {agentResults.length > 0 && !selectedAgent && (
                                <div className="border rounded max-h-48 overflow-y-auto">
                                    {agentResults.map((u) => (
                                        <div
                                            key={u.id}
                                            onClick={() => {
                                                setSelectedAgent(u);
                                                setAgentSearch("");
                                                setAgentResults([]);
                                            }}
                                            className="px-3 py-2 cursor-pointer hover:bg-gray-50"
                                        >
                                            <div className="font-medium text-sm">
                                                {u.first_name} {u.last_name}
                                            </div>
                                            <div className="text-xs text-gray-500">
                                                {u.mobile}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* SELECTED AGENT PREVIEW */}
                            {selectedAgent && (
                                <div className="flex items-center justify-between bg-gray-50 border rounded px-3 py-2">
                                    <div>
                                        <div className="text-sm font-medium">
                                            {selectedAgent.first_name} {selectedAgent.last_name}
                                        </div>
                                        <div className="text-xs text-gray-500">
                                            {selectedAgent.mobile}
                                        </div>
                                    </div>

                                    <button
                                        onClick={() => setSelectedAgent(null)}
                                        className="text-xs text-red-600"
                                    >
                                        Change
                                    </button>
                                </div>
                            )}
                        </div>
                    )}


                    {actionType === "update_schedule" && (
                        <>
                            <div className="mb-4">
                                <label className="block text-sm font-medium mb-1">New Date</label>
                                <input
                                    type="date"
                                    value={newDate}
                                    onChange={(e) => setNewDate(e.target.value)}
                                    className="w-full border px-3 py-2 rounded"
                                />
                            </div>

                            <div className="mb-4">
                                <label className="block text-sm font-medium mb-1">New Time</label>
                                <input
                                    type="time"
                                    value={newTime}
                                    onChange={(e) => setNewTime(e.target.value)}
                                    className="w-full border px-3 py-2 rounded"
                                />
                            </div>
                        </>
                    )}

                    {actionType === "update_follow_up" && (
                        <div className="mb-4">
                            <p className="text-sm text-gray-600 mb-2">
                                Current: <span className="font-medium text-gray-900">{fmtDayMonth(followUpDate)}</span>
                                {scheduledDate && <> (visit {fmtDayMonth(scheduledDate)})</>}
                            </p>
                            {visitPassed ? (
                                <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                    Visit date has passed — reschedule first.
                                </p>
                            ) : (
                                <>
                                    <label className="block text-sm font-medium mb-1">New Follow-up Date</label>
                                    <input
                                        type="date"
                                        value={newFollowUp}
                                        min={todayStr}
                                        max={scheduledDate || undefined}
                                        onChange={(e) => {
                                            setNewFollowUp(e.target.value);
                                            setFollowUpError("");
                                        }}
                                        className={`w-full border px-3 py-2 rounded ${followUpError ? "border-red-400" : ""}`}
                                    />
                                    {followUpError && (
                                        <p className="text-red-600 text-sm mt-1">{followUpError}</p>
                                    )}
                                </>
                            )}
                        </div>
                    )}

                    {actionType === "update_payment" && (
                        <div className="mb-4">
                            <label className="block text-sm font-medium mb-1">Payment Method</label>
                            <select
                                value={paymentMethod}
                                onChange={(e) => setPaymentMethod(e.target.value)}
                                className="w-full border px-3 py-2 rounded"
                            >
                                <option value="">— Select —</option>
                                <option value="cash">Cash</option>
                                <option value="upi">UPI</option>
                                <option value="online">Online</option>
                            </select>

                            {(paymentMethod === "cash" || paymentMethod === "upi") && (
                                <div className="mt-3">
                                    <label className="block text-sm font-medium mb-1">Upload Proof</label>
                                    <input
                                        type="file"
                                        onChange={(e) => setPaymentProof(e.target.files?.[0] || null)}
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    {actionType === "upload_document" && (
                        <>
                            <div className="mb-4">
                                <label className="block text-sm font-medium mb-1">Document Name</label>
                                <input
                                    className="w-full border px-3 py-2 rounded"
                                    value={docName}
                                    onChange={(e) => setDocName(e.target.value)}
                                />
                            </div>

                            <div className="mb-4">
                                <label className="block text-sm font-medium mb-1">Document Type</label>
                                <select
                                    value={docType}
                                    onChange={(e) => setDocType(e.target.value)}
                                    className="w-full border px-3 py-2 rounded"
                                >
                                    <option value="cash_receipt">Cash Receipt</option>
                                    <option value="lab_report">Lab Report</option>
                                    <option value="prescription">Prescription</option>
                                    <option value="other">Other</option>
                                </select>
                            </div>

                            <div className="mb-4">
                                <label className="block text-sm font-medium mb-1">Upload File</label>
                                <input
                                    type="file"
                                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                                />
                            </div>
                        </>
                    )}

                    {/* REMARKS */}
                    <div>
                        <label className="block text-sm font-medium mb-1">Remarks</label>
                        <textarea
                            value={remarks}
                            onChange={(e) => setRemarks(e.target.value)}
                            className="w-full border px-3 py-2 rounded"
                            rows={3}
                        />
                    </div>

                    {error && <p className="text-red-600 text-sm mt-2">{error}</p>}
                </div>
                {/* AGENTS ON THIS BOOKING */}
                {(() => {
                    // Prefer `team` (has creator / current markers); fall back to "Name - Role" strings.
                    const people: AgentStackPerson[] =
                        team && team.length > 0
                            ? [...team].sort((a, b) => {
                                const rank = (p: AgentStackPerson) => (p.is_creator ? 0 : p.is_current ? 1 : 2);
                                return rank(a) - rank(b);
                            })
                            : (agentList || []).map((s: string, i: number) => {
                                const k = (s || "").lastIndexOf(" - ");
                                return { id: i, name: k > 0 ? s.slice(0, k) : s, role: k > 0 ? s.slice(k + 3) : "" };
                            });
                    if (people.length === 0) return null;
                    return (
                        <div className="border-t bg-white px-4 py-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    Agents on this booking
                                </span>
                                {team && team.length > 0 && (
                                    <span className="flex items-center gap-2 text-[11px] text-gray-500">
                                        <span className="inline-flex items-center gap-1">
                                            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#635bff]" /> Created
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                            <span className="h-2.5 w-2.5 rounded-full bg-green-500" /> Handling now
                                        </span>
                                    </span>
                                )}
                            </div>
                            <ul className="max-h-48 space-y-1 overflow-y-auto">
                                {people.map((p) => (
                                    <li key={p.id} className="flex items-center gap-2.5 rounded-md px-1.5 py-1 hover:bg-gray-50">
                                        <UserAvatar
                                            name={p.name}
                                            role={p.role}
                                            mobile={p.mobile}
                                            isCreator={p.is_creator}
                                            isCurrent={p.is_current}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-medium text-gray-900">{p.name || "Unknown"}</div>
                                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-gray-500">
                                                {p.role && <span>{p.role === "User" ? "Customer" : p.role}</span>}
                                                {p.mobile && <span className="tabular-nums">· {p.mobile}</span>}
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                                            {p.is_creator && (
                                                <span className="rounded bg-[#635bff]/10 px-1.5 py-px text-[10px] font-medium text-[#635bff]">Created</span>
                                            )}
                                            {p.is_current && (
                                                <span className="rounded bg-green-50 px-1.5 py-px text-[10px] font-medium text-green-700">Handling now</span>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    );
                })()}

                {/* FOOTER */}
                <div className="p-3 border-t bg-white flex justify-end gap-2">
                    <button
                        className="px-3 py-2 border rounded text-sm"
                        onClick={onClose}
                        disabled={loading}
                    >
                        Cancel
                    </button>

                    <button
                        onClick={handleSubmit}
                        disabled={isSubmitDisabled}
                        className="px-4 py-2 rounded bg-[#635bff] text-white text-sm disabled:opacity-50"
                    >
                        {loading ? "Saving…" : "Update"}
                    </button>
                </div>
            </aside>
        </>
    );
}
