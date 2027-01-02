// src/pages/BookingEdit.tsx
import React, { useEffect, useMemo, useState } from "react";
import BookingHistoryItem from "../components/BookingHistoryItem";
import { historyDayLabel } from "../utils/bookingHistory";
import BookingPaymentItem from "../components/BookingPaymentItem";
import BookingDocumentsDrawer from "../components/BookingDocumentsDrawer";
import { useParams, useNavigate } from "react-router-dom";

import Header from "../components/Header";
import Sidebar from "../components/Sidebar";

import CustomerDetailsSection from "../components/booking-create/CustomerDetailsSection";
import BookingDetailsSection from "../components/booking-create/BookingDetailsSection";
import ReviewSection from "../components/booking-create/ReviewSection";

import PatientTestsDrawer from "../components/PatientTestsDrawer";
import ChangesDrawer from "../components/booking-create/ChangesDrawer";

import { customerApi } from "../api/axios";
import type { ItemRow } from "./BookingCreate"; // Reuse interface
import { Home, TestTube2, ClipboardCheck, FileText, IndianRupee, Pencil, PhoneOutgoing, History } from "lucide-react";
import FormDrawer from "../components/FormDrawer";
import CommonDrawer from "../components/CommonDrawer";
import BookingEditDrawer from "../components/BookingEditDrawer";
import CallViaTlButton from "../components/calls/CallViaTlButton";
import AskLocationButton from "../components/location/AskLocationButton";
import ChangeAddressConfirm from "../components/location/ChangeAddressConfirm";
import AddressLocationActions from "../components/location/AddressLocationActions";
import { bookingPinEditable, changeBookingAddress, getBookingMap, phleboOnTheWay, type BookingMap } from "../api/phleboTracker";
import { toast } from "react-toastify";

const ALL_TABS = [

    {
        index: 0,
        label: "Customer Details",
        icon: <Home className="w-5 h-5" />,
    },
    {
        index: 1,
        label: "Booking Details",
        icon: <TestTube2 className="w-5 h-5" />,
    },
    {
        index: 2,
        label: "Review & Confirm",
        icon: <ClipboardCheck className="w-5 h-5" />,
    },
];

const B_TABS = [
    {
        index: 2,
        label: "Review & Confirm",
        icon: <ClipboardCheck className="w-5 h-5" />,
    },
];


const BookingEdit: React.FC = () => {
    const { id } = useParams();
    const navigate = useNavigate();

    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<number>(0);

    // ================================
    // EDITABLE BOOKING STATE
    // ================================
    const [customer, setCustomer] = useState<any>(null);
    const [address, setAddress] = useState<any>(null);
    const [items, setItems] = useState<ItemRow[]>([]);

    const [scheduledDate, setScheduledDate] = useState("");
    const [scheduledSlot, setScheduledSlot] = useState("");

    const [adminDiscount, setAdminDiscount] = useState(0);
    const [couponDiscount, setCouponDiscount] = useState(0);

    // ================================
    // DRAWERS
    // ================================
    const [drawerTests, setDrawerTests] = useState(false);
    const [drawerChanges, setDrawerChanges] = useState(false);

    // ================================
    // ORIGINAL BOOKING SNAPSHOT
    // ================================
    const [originalBooking, setOriginalBooking] = useState<any>(null);

    // openPatientDrawer

    const [openPatientDrawer, setOpenPatientDrawer] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)
    const [tabs, setTabs] = useState(ALL_TABS)

    //isLoading 
    const [isLoading, setIsLoading] = useState(false)

    // --- Drawer states ---
    const [drawerPayments, setDrawerPayments] = useState<{
        open: boolean;
        id: string | null;
    }>({ open: false, id: null });

    const [drawerDocuments, setDrawerDocuments] = useState<{
        open: boolean;
        id: string | null;
    }>({ open: false, id: null });

    // Admin: remove / restore documents (soft delete)
    const isAdminUser = (() => {
        try {
            return JSON.parse(localStorage.getItem("user") || "null")?.role?.name === "Admin";
        } catch {
            return false;
        }
    })();

    const [drawerHistory, setDrawerHistory] = useState<{
        open: boolean;
        id: string | null;
    }>({ open: false, id: null });

    const [drawerEdit, setDrawerEdit] = useState<{
        open: boolean;
        id: string | null;
        row: any,
    }>({ open: false, id: null, row: null, });

    const visibleTabs = (status) => {
        if (!["sample_collected", "payment_collected", "report_uploaded", "health_manager", "dietitian", "completed", "cancelled"].includes(status)) return ALL_TABS;
        setActiveTab(2)
        return B_TABS;
    };

    const handleMakeCall = async (booking_id) => {
        try {
            const res = await customerApi.post("/calls/connect/", {
                "call_type": "booking",
                "booking_id": booking_id
            })
            alert("Call initiated");
        } catch (err: any) {
            console.error(err);
            alert("Failed to initiat call " + String(err.serverMessage));
        } finally {
            //setSaving(false);
        }
    }

    // ================================
    // LOAD BOOKING DETAILS
    // ================================
    useEffect(() => {
        (async () => {
            try {
                const res = await customerApi.get(`/bookings/${id}/`);
                const data = res.data ?? res;

                setOriginalBooking(data);

                // Correct customer:
                setCustomer(data.user_detail);

                // Correct address:
                setAddress(data.address_detail);

                // Correct items:
                const mapped = (data.items || []).map((i: any) => {
                    let itemType: "lab_test" | "lab_package" = "lab_test";
                    let itemData = null;

                    if (i.lab_test_detail) {
                        itemType = "lab_test";
                        itemData = i.lab_test_detail;
                    } else if (i.package_detail) {
                        itemType = "lab_package";
                        itemData = i.package_detail;
                    }

                    return {
                        id: i.id,
                        itemType,
                        item: itemData,
                        price: i.base_price,
                        offer_price: i.offer_price,
                        patient: i.patient_detail,
                    };
                });

                setItems(mapped);

                // Correct schedule fields
                setScheduledDate(data.scheduled_date || "");
                setScheduledSlot(data.scheduled_time_slot || "");

                setAdminDiscount(Number(data.admin_discount || 0));
                setCouponDiscount(Number(data.coupon_discount || 0));
                setTabs(visibleTabs(data.status))

            } catch (err) {
                console.error(err);
                alert("Failed to load booking");
            }
        })();
    }, [id]);


    // ================================
    // COMPUTED TOTALS
    // ================================
    const baseSum = useMemo(
        () => items.reduce((s, i) => s + Number(i.price), 0),
        [items]
    );

    const offerSum = useMemo(
        () => items.reduce((s, i) => s + Number(i.offer_price), 0),
        [items]
    );

    // const coreDiscount = baseSum - offerSum;
    // const totalDiscount = coreDiscount + adminDiscount + couponDiscount;
    // const finalAmount = Math.max(0, baseSum - totalDiscount);

    const coreDiscount = baseSum - offerSum;

    const totalDiscount = adminDiscount + couponDiscount;

    const finalAmount = Math.max(
        0,
        offerSum - adminDiscount - couponDiscount
    );

    // ================================
    // UPDATE BOOKING
    // ================================
    const handleUpdateBooking = async (finalRemark: string) => {
        try {
            if (!originalBooking) return;

            const actions: string[] = [];
            const payload: any = {
                actions,
                remarks: finalRemark || "Updated from CRM",
            };

            // -----------------------------
            // 1️⃣ Schedule change
            // -----------------------------
            if (
                originalBooking.scheduled_date !== scheduledDate ||
                originalBooking.scheduled_time_slot !== scheduledSlot
            ) {
                actions.push("update_schedule");
                payload.scheduled_date = scheduledDate;
                payload.scheduled_time_slot = scheduledSlot;
            }

            // -----------------------------
            // 2️⃣ Items change
            // -----------------------------
            const originalItemIds = originalBooking.items.map((i: any) => i.id).sort();
            const updatedItemIds = items.map((i) => i.id).sort();

            const itemsChanged =
                originalItemIds.length !== updatedItemIds.length ||
                originalItemIds.some((id: number, i: number) => id !== updatedItemIds[i]);

            if (itemsChanged) {
                actions.push("update_items");
                payload.items = items.map((i) => ({
                    id: i.id,
                    patient: i.patient?.id,
                    base_price: i.price,
                    offer_price: i.offer_price,
                    product_type: i.itemType,
                    product_id: i.item?.id,
                }));
            }

            // -----------------------------
            // 3️⃣ Discount change
            // -----------------------------
            if (
                Number(originalBooking.admin_discount) !== adminDiscount ||
                Number(originalBooking.coupon_discount) !== couponDiscount
            ) {
                actions.push("update_discounts");
                payload.admin_discount = adminDiscount;
                payload.coupon = originalBooking.coupon?.id || null;
            }

            // -----------------------------
            // Nothing changed
            // -----------------------------
            if (actions.length === 0) {
                alert("No changes detected.");
                return;
            }

            // 🔥 SINGLE BULK CALL
            await customerApi.patch(`/bookings-bulk-update/${id}/`, payload);

            alert("Booking updated successfully!");
            navigate("/bookings");
        } catch (err) {
            console.error("Bulk update failed", err);
            alert("Failed to update booking");
        }
    };


    // Refresh only the address / location fields after a pin is saved or removed
    const refreshLocation = async () => {
        try {
            const res = await customerApi.get(`/bookings/${id}/`);
            const data = res.data ?? res;
            setOriginalBooking((b: any) =>
                b
                    ? {
                          ...b,
                          address_detail: data.address_detail,
                          directions_url: data.directions_url,
                          directions_kind: data.directions_kind,
                      }
                    : b
            );
            // Same address: fresh pin fields. A different one (changed from the Map drawer): follow it.
            setAddress((a: any) => data.address_detail ?? a);
        } catch (err) {
            console.error("Failed to refresh location", err);
        }
    };

    // Change-address rules + live stage from the booking map endpoint
    const [mapInfo, setMapInfo] = useState<BookingMap | null>(null);
    const [mapTick, setMapTick] = useState(0);
    useEffect(() => {
        let alive = true;
        getBookingMap(id as string)
            .then((m) => alive && setMapInfo(m))
            .catch(() => alive && setMapInfo(null));
        return () => {
            alive = false;
        };
    }, [id, mapTick]);

    const afterLocationChange = () => {
        refreshLocation();
        setMapTick((k) => k + 1);
    };

    const changeSupported = typeof mapInfo?.can_change_address === "boolean";
    const addressLockedReason =
        changeSupported && !mapInfo?.can_change_address
            ? mapInfo?.change_address_reason || "The visit address can't be changed now."
            : null;

    // Edit mode: picking another saved address (or a new one) saves it at once
    // through POST crm/bookings/<id>/address/ (status unchanged, logged in history).
    const [pendingAddress, setPendingAddress] = useState<any | null>(null);
    const selectVisitAddress = (addr: any) => {
        if (!addr?.id || addr.id === originalBooking?.address_detail?.id) {
            if (addr) setAddress(addr);
            return;
        }
        if (!changeSupported) {
            toast.error("Changing the visit address isn't available yet.");
            return;
        }
        if (addressLockedReason) {
            toast.error(addressLockedReason);
            return;
        }
        setPendingAddress(addr); // saved from the in-app confirm
    };
    const confirmVisitAddress = async (remarks: string) => {
        const addr = pendingAddress;
        if (!addr?.id) return;
        try {
            const fresh = await changeBookingAddress(String(id), addr.id, remarks || undefined);
            if (fresh && typeof fresh === "object" && "directions_kind" in fresh) setMapInfo(fresh);
            setAddress(addr);
            setPendingAddress(null);
            toast.success("Visit address changed");
            afterLocationChange();
        } catch (e: any) {
            const msg = e?.response?.data?.detail || e?.serverMessage || "Couldn't change the address";
            throw Object.assign(new Error(msg), { serverMessage: msg }); // shown inside the dialog
        }
    };

    // Paid / later / cancelled: chip + Map only (server flag wins when sent)
    const pinEditable = bookingPinEditable((mapInfo as any) ?? originalBooking);

    const renderLocationActions = (addr: any) =>
        addr?.id != null && addr.id === originalBooking?.address_detail?.id ? (
            <AddressLocationActions
                address={originalBooking.address_detail}
                bookingId={originalBooking.id}
                bookingRef={originalBooking.ref_id ?? null}
                onChanged={afterLocationChange}
                pinEditable={pinEditable}
            />
        ) : null;

    const goNext = () => setActiveTab((t) => Math.min(t + 1, ALL_TABS.length - 1));
    const goBack = () => setActiveTab((t) => Math.max(t - 1, 0));

    if (!originalBooking) {
        return <div className="p-6">Loading booking…</div>;
    }

    // Admins can open Documents even with none left (to restore a removed one)
    // once the API reports soft-delete fields.
    const canOpenDocs = (originalBooking.document_count ?? 0) > 0 || (isAdminUser && originalBooking.is_active !== undefined);

    return (
        <div className="flex h-screen bg-gray-50">
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            {/* ================= MAIN ================= */}
            <div className="flex-1 flex flex-col overflow-hidden">
                <Header
                    onMenuToggle={() => setSidebarOpen(true)}
                    title={`Edit Booking #${id}`}
                />

                <main className="flex-1 overflow-y-auto p-4 lg:p-6">
                    {originalBooking.is_active === false && (
                        <div className="mb-4 rounded-lg border border-gray-300 bg-gray-100 px-3 py-2 text-sm text-gray-700 break-words">
                            <span className="font-semibold">This booking is deactivated.</span>{" "}
                            Changes are refused until an Admin restores it (Bookings, Show inactive).
                            {originalBooking.deactivation_reason ? ` Reason: ${originalBooking.deactivation_reason}` : ""}
                        </div>
                    )}
                    {/* TABS */}
                    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">

                        {/* ================= LEFT: TABS ================= */}
                        <div className="flex flex-wrap gap-2">
                            {tabs.map((tab, index) => {
                                const isActive = activeTab === tab.index;

                                return (
                                    <button
                                        key={index}
                                        onClick={() => setActiveTab(tab.index)}
                                        className={`
            flex items-center gap-2 
            px-4 py-2 rounded-lg text-sm font-medium
            transition-all
            ${isActive
                                                ? "bg-primary text-white shadow"
                                                : "bg-gray-100 text-gray-700 hover:bg-gray-200"}
          `}
                                    >
                                        {tab.icon}
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ================= RIGHT: ACTION BUTTONS ================= */}
                        <div className="flex items-center gap-2 self-start sm:self-auto">

                            <button
                                className="p-1 rounded-md hover:bg-gray-100"
                                title="Call"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleMakeCall(originalBooking.id);
                                }}
                            >
                                <PhoneOutgoing className="w-5 h-5 text-gray-600 hover:text-primary" />
                            </button>
                            <CallViaTlButton payload={{ call_type: "booking", booking_id: originalBooking.id }} />
                            <AskLocationButton target={{ context: "booking", context_id: originalBooking.id }} />

                            <button
                                className="p-1 rounded-md hover:bg-gray-100 cursor-pointer" title="Edit"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setDrawerEdit({ open: true, id: originalBooking.id, row: originalBooking })
                                }}
                            >
                                <Pencil className="w-5 h-5 text-gray-600 hover:text-primary" />
                            </button>

                            <button
                                className="p-1 hover:bg-gray-100 rounded"
                                title="History"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setDrawerHistory({ open: true, id: originalBooking.id })
                                }}
                            >
                                <History className="w-5 h-5 text-gray-600 hover:text-primary" />
                            </button>

                            <button
                                className={`p-1 rounded-md ${(originalBooking.payment_count ?? 0) > 0
                                    ? "hover:bg-gray-100"
                                    : "opacity-40 cursor-not-allowed"
                                    }`}
                                disabled={!((originalBooking.payment_count ?? 0) > 0)}
                                title="Payments"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    (originalBooking.payment_count ?? 0) > 0 && setDrawerPayments({ open: true, id: originalBooking.id })
                                }}
                            >
                                <IndianRupee className="w-5 h-5 text-gray-600 hover:text-primary" />
                            </button>

                            <button
                                className={`p-1 rounded-md ${canOpenDocs
                                    ? "hover:bg-gray-100"
                                    : "opacity-40 cursor-not-allowed"
                                    }`}
                                disabled={!canOpenDocs}
                                title="Documents"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (canOpenDocs) setDrawerDocuments({ open: true, id: originalBooking.id })
                                }}
                            >
                                <FileText className="w-5 h-5 text-gray-600 hover:text-primary" />
                            </button>

                        </div>
                    </div>



                    {/* PANELS */}
                    <div className="space-y-6">
                        {/* CUSTOMER SECTION */}
                        {activeTab === 0 && (
                            <CustomerDetailsSection
                                mode="edit"
                                customer={customer}
                                address={address}
                                onSelectCustomer={setCustomer}
                                onSelectAddress={selectVisitAddress}
                                renderSelectedActions={renderLocationActions}
                                pinEditable={pinEditable}
                                addressLockedReason={addressLockedReason}
                                onContinue={goNext}
                                onOpenSelectCustomer={() => { }}
                            />
                        )}

                        {/* BOOKING DETAILS */}
                        {activeTab === 1 && (
                            <BookingDetailsSection
                                customer={customer}
                                items={items}
                                setItems={setItems}
                                scheduledDate={scheduledDate}
                                setScheduledDate={setScheduledDate}
                                scheduledSlot={scheduledSlot}
                                setScheduledSlot={setScheduledSlot}
                                onBack={goBack}
                                onContinue={goNext}
                                onOpenTestsDrawer={() => setDrawerTests(true)}
                                originalScheduledDate={originalBooking?.scheduled_date ?? null}
                                storedFollowUpDate={originalBooking?.follow_up_date ?? null}
                            />
                        )}

                        {/* REVIEW */}
                        {activeTab === 2 && (
                            <ReviewSection
                                mode="edit"
                                onAdminDiscountChange={(v) => setAdminDiscount(v)}
                                customer={customer}
                                address={address}
                                items={items}
                                scheduledDate={scheduledDate}
                                scheduledSlot={scheduledSlot}
                                baseSum={baseSum}
                                offerSum={offerSum}
                                coreDiscount={coreDiscount}
                                adminDiscount={adminDiscount}
                                couponDiscount={couponDiscount}
                                totalDiscount={totalDiscount}
                                finalAmount={finalAmount}
                                onBack={goBack}
                                originalBooking={originalBooking}
                                addressActions={renderLocationActions(address)}
                                onSubmit={() => setDrawerChanges(true)}
                                isLoading={isLoading}
                            />
                        )}
                    </div>
                </main>

                {/* PATIENT TESTS DRAWER */}
                <PatientTestsDrawer
                    open={drawerTests}
                    onClose={() => setDrawerTests(false)}
                    customer={customer}
                    items={items}
                    setItems={setItems}
                    onOpenAddPatient={() => setOpenPatientDrawer(true)}
                    refreshKey={refreshKey}
                />
                <FormDrawer
                    open={openPatientDrawer}
                    onClose={() => setOpenPatientDrawer(false)}
                    heading="Add Patients"
                    apiUrl="/crm/patients/"
                    method="POST"
                    initialData={{ user: customer?.id }}
                    formFields={[
                        { name: "user", label: "User", type: "text", disabled: true },
                        { name: "first_name", label: "First Name", type: "text", required: true },
                        { name: "last_name", label: "Last Name", type: "text" },
                        {
                            name: "gender", label: "Gender", type: "select", options: [
                                { label: "Male", value: "Male" },
                                { label: "Female", value: "Female" },
                                { label: "Other", value: "Other" },
                            ]
                        },
                        { name: "age", label: "Age", type: "number", required: true },
                    ]}
                    onSuccess={() => {
                        setOpenPatientDrawer(false);
                        setRefreshKey(k => k + 1)
                    }}
                />

                {/* CHANGES CONFIRM DRAWER */}
                <ChangesDrawer
                    open={drawerChanges}
                    onClose={() => setDrawerChanges(false)}
                    original={originalBooking}
                    getUpdated={() => ({
                        customer,
                        address,
                        items,
                        scheduledDate,
                        scheduledSlot,
                        adminDiscount,
                        couponDiscount,
                        baseSum,
                        offerSum,
                        coreDiscount,
                        totalDiscount,
                        finalAmount,
                    })}
                    onConfirm={handleUpdateBooking}
                />
            </div>

            {/* ------------------------- EditBooking DRAWER ------------------------- */}
            <BookingEditDrawer
                open={drawerEdit.open}
                agentList={drawerEdit.row?.view_stack}
                team={drawerEdit.row?.team}
                refId={drawerEdit.row?.ref_id}
                onClose={() => setDrawerEdit({ open: false, id: null, row: null })}
                bookingId={drawerEdit.id}
                currentStatus={drawerEdit.row?.status}
                followUpDate={drawerEdit.row?.follow_up_date ?? null}
                scheduledDate={drawerEdit.row?.scheduled_date ?? null}
                onSuccess={() => window.location.reload()}
            />

            {/* ------------------------- PAYMENTS DRAWER ------------------------- */}
            <CommonDrawer
                open={drawerPayments.open}
                onClose={() => setDrawerPayments({ open: false, id: null })}
                apiUrl={
                    drawerPayments.id
                        ? `/payments/?booking=${drawerPayments.id}&page_size=100`
                        : null
                }
                heading={`Payments for Booking #${drawerPayments.id}`}
                noDataMsg="No payments found"
                noDataSubMsg="No transactions recorded for this booking"

                /** ⭐ Fully Upgraded Payment Card (Old CRM Style) */
                renderItem={(p: any, refreshList: () => void) => (
          <BookingPaymentItem
            payment={p}
            onRefresh={async () => {
              try {
                await customerApi.post(`/payments/booking/${drawerPayments.id}/refresh-latest/`);
              } catch (err) {
                console.error("Failed to update payment", err);
              }
              refreshList();
            }}
          />
        )}

            />


            {/* ------------------------- DOCUMENTS DRAWER ------------------------- */}
            <BookingDocumentsDrawer
                open={drawerDocuments.open}
                bookingId={drawerDocuments.id}
                isAdmin={isAdminUser}
                onClose={() => setDrawerDocuments({ open: false, id: null })}
                onChanged={(delta) =>
                    setOriginalBooking((b: any) =>
                        b ? { ...b, document_count: Math.max(0, (b.document_count ?? 0) + delta) } : b
                    )
                }
            />

            {/* ------------------------- HISTORY DRAWER ------------------------- */}
            <CommonDrawer
                open={drawerHistory.open}
                onClose={() => setDrawerHistory({ open: false, id: null })}
                apiUrl={
                    drawerHistory.id
                        ? `/booking-actions/?booking=${drawerHistory.id}&page_size=100`
                        : null
                }
                heading="Action History"
                noDataMsg="No history"
                noDataSubMsg="No actions logged for this booking"
                renderItem={(h: any) => <BookingHistoryItem entry={h} />}
        variant="timeline"
        groupLabel={historyDayLabel}

            />

            {/* Change the visit address (selected card / + Add Address) */}
            <ChangeAddressConfirm
                target={pendingAddress}
                refText={originalBooking.ref_id}
                onTheWay={phleboOnTheWay(mapInfo)}
                onCancel={() => setPendingAddress(null)}
                onConfirm={confirmVisitAddress}
            />
        </div>
    );
};

export default BookingEdit;
