import React, { useMemo, useRef, useState } from "react";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";
import CustomerAddressDrawer from "../components/CustomerAddressDrawer";
import PatientTestsDrawer from "../components/PatientTestsDrawer";
import { customerApi } from "../api/axios";
import { TIME_SLOTS, isSlotExpired } from "../utils/timeSlots";
import { useSearchParams } from "react-router-dom";
import { useEffect } from "react";


// --- Components (we will create these next) ---
import CustomerDetailsSection from "../components/booking-create/CustomerDetailsSection";
import BookingDetailsSection from "../components/booking-create/BookingDetailsSection";
import ReviewSection from "../components/booking-create/ReviewSection";
import FormDrawer from "../components/FormDrawer";
import { Target } from "lucide-react";
import { prettyMobile, titleCase, type LeadDetail } from "../utils/leads";

export interface ItemRow {
    id: number;
    patient: any;
    itemType: "lab_test" | "lab_package";
    item: any;
    price: string;
    offer_price: string;
}


const BookingCreate: React.FC = () => {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [activeTab, setActiveTab] = useState(0);
    const [searchParams] = useSearchParams();
    const customerParam = searchParams.get("customer");
    // Lead conversion (opt-in): only active when ?lead= is present
    const leadParam = searchParams.get("lead");
    const patientParam = searchParams.get("patient");
    const [leadInfo, setLeadInfo] = useState<LeadDetail | null>(null);
    const leadPrefilled = useRef(false);

    // -------------- booking data --------------
    const [customer, setCustomer] = useState<any>(null);
    const [address, setAddress] = useState<any>(null);
    const [items, setItems] = useState<ItemRow[]>([]);

    const baseSum = useMemo(() => items.reduce((s, i) => s + Number(i.price), 0), [items]);
    const offerSum = useMemo(() => items.reduce((s, i) => s + Number(i.offer_price), 0), [items]);

    const coreDiscount = baseSum - offerSum;
    const [adminDiscount, setAdminDiscount] = useState(0);
    const [couponDiscount, setCouponDiscount] = useState(0);

    const totalDiscount = coreDiscount + adminDiscount + couponDiscount;
    const finalAmount = Math.max(0, baseSum - totalDiscount);

    // schedule
    const today = new Date().toISOString().split("T")[0];
    const [scheduledDate, setScheduledDate] = useState("");
    const [scheduledSlot, setScheduledSlot] = useState("");

    // drawers
    const [drawerCustomer, setDrawerCustomer] = useState(false);
    const [drawerTests, setDrawerTests] = useState(false);

    // openPatientDrawer

    const [openPatientDrawer, setOpenPatientDrawer] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)

    // -------------- parent tab navigation --------------
    const goNext = () => setActiveTab((prev) => prev + 1);
    const goBack = () => setActiveTab((prev) => prev - 1);

    //isLoading 
    const [isLoading, setIsLoading] = useState(false)


    // -------------- create booking --------------
    const handleCreateBooking = async () => {
        setIsLoading(true)
        try {
            const payload = {
                user: customer.id,
                address: address.id,
                scheduled_date: scheduledDate,
                scheduled_time_slot: scheduledSlot,
                admin_discount: adminDiscount,
                coupon_discount: couponDiscount,
                discount_amount: totalDiscount,
                base_total: baseSum,
                offer_total: offerSum,
                final_amount: finalAmount,
                total_savings: baseSum - finalAmount,
                remarks: leadParam ? `Created from lead ${leadInfo?.ref_id || `#${leadParam}`}` : "Created from CRM",
                items: items.map((i) => ({
                    patient: i.patient?.id,
                    base_price: i.price,
                    offer_price: i.offer_price,
                    product_type: i.itemType,
                    product_id: i.item?.id,
                })),
            };

            const res = await customerApi.post("/bookings/", payload);
            if (res?.id) {
                if (leadParam) {
                    // stay loading (Create disabled) until the lead is linked
                    // and the page redirects — a second click would create a
                    // duplicate booking
                    await linkLeadToBooking(res.id);
                    return;
                }
                setIsLoading(false)
                alert("Booking created!");
                window.location.href = "/bookings";
            }
        } catch (err) {
            console.error(err);
            setIsLoading(false)
            alert("Failed to create booking");
        }
    };
    // Lead conversion: link the new booking to the lead, then go back to it
    const linkLeadToBooking = async (bookingId: string) => {
        try {
            await customerApi.post(`/leads/${leadParam}/convert/`, { booking_id: bookingId });
            alert("Booking created and lead converted");
            window.location.href = `/leads?open=${leadParam}`;
        } catch (err: any) {
            console.error(err);
            const msg = err?.response?.data?.detail || err?.serverMessage || "Unknown error";
            alert(`Booking created, but the lead could not be linked: ${msg}. Open the lead and use Link booking.`);
            window.location.href = "/bookings";
        }
    };

    // Lead conversion: pre-fill items (for the lead's patient) and schedule, once
    useEffect(() => {
        if (!leadParam || !customerParam || leadPrefilled.current) return;
        let cancelled = false;
        (async () => {
            try {
                const [lead, patientsRes] = await Promise.all([
                    customerApi.get<LeadDetail>(`/leads/${leadParam}/`),
                    customerApi.get("/crm/patients/", { params: { customer: customerParam, page_size: 50 } }),
                ]);
                if (cancelled || leadPrefilled.current) return;
                leadPrefilled.current = true;
                setLeadInfo(lead);
                const patients = patientsRes?.results ?? patientsRes?.data ?? [];
                const list = Array.isArray(patients) ? patients : [];
                const patient = list.find((p: any) => String(p.id) === String(patientParam)) || list[0];
                if (patient) {
                    const rows: ItemRow[] = (lead.items || [])
                        .filter((i) => i.available && i.product_id != null)
                        .map((i) => ({
                            id: Date.now() + Math.random(),
                            patient,
                            itemType: i.product_type,
                            item: { id: i.product_id, name: i.name, price: i.price, offer_price: i.offer_price },
                            price: String(i.price ?? i.offer_price ?? 0),
                            offer_price: String(i.offer_price ?? i.price ?? 0),
                        }));
                    if (rows.length) setItems((prev) => [...prev, ...rows]);
                }
                if (lead.preferred_date && lead.preferred_date >= today) {
                    setScheduledDate(lead.preferred_date);
                    if (lead.preferred_time_slot) setScheduledSlot(lead.preferred_time_slot);
                }
            } catch (err) {
                console.error("Failed to load lead for conversion", err);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [leadParam, customerParam, patientParam, today]);

    useEffect(() => {
        if (!customerParam) return;

        async function fetchCustomer() {
            try {
                const res = await customerApi.get(`/crm/users/${customerParam}/`);
                if (res && res.id) {
                    setCustomer(res);
                }
            } catch (err) {
                console.error("Failed to fetch customer", err);
            }
        }

        fetchCustomer();
    }, [customerParam]);
    // -----------------------------------------
    // ------------ UI RENDER ------------------
    // -----------------------------------------
    return (
        <div className="flex h-screen bg-gray-50">
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            <div className="flex-1 flex flex-col overflow-hidden">
                <Header title="Create Booking" onMenuToggle={() => setSidebarOpen(true)} />

                <main className="flex-1 overflow-y-auto p-4 lg:p-6">

                    {/* ---- Lead conversion banner (only with ?lead=) ---- */}
                    {leadParam && (
                        <div className="mb-4 flex flex-col gap-2 rounded-lg border border-[#635bff]/30 bg-[#635bff]/5 px-3 py-2.5 text-sm sm:flex-row sm:items-center">
                            <div className="flex min-w-0 flex-1 gap-2">
                                <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#635bff]" aria-hidden />
                                <div className="min-w-0">
                                    <div className="break-words font-medium text-gray-900">
                                        Converting lead {leadInfo?.ref_id || `#${leadParam}`}
                                        {leadInfo && ` · ${leadInfo.name} · ${prettyMobile(leadInfo.mobile)}`}
                                    </div>
                                    {leadInfo && (leadInfo.address_line || leadInfo.city || leadInfo.pincode) && (
                                        <div className="mt-0.5 break-words text-xs text-gray-600">
                                            Address on lead: {[leadInfo.address_line, titleCase(leadInfo.city), leadInfo.pincode].filter(Boolean).join(", ")}
                                            {" "}— pick or add the booking address below.
                                        </div>
                                    )}
                                </div>
                            </div>
                            <a
                                href={`/leads?open=${leadParam}`}
                                className="self-start text-sm font-medium text-[#635bff] hover:underline sm:self-auto"
                            >
                                Cancel
                            </a>
                        </div>
                    )}

                    {/* ---- Tab Buttons ---- */}
                    <div className="flex flex-wrap gap-2 mb-6">
                        {["Customer Details", "Booking Details", "Review & Confirm"].map(
                            (label, index) => (
                                <button
                                    key={index}
                                    onClick={() => setActiveTab(index)}
                                    className={`px-4 py-2 rounded-lg text-sm font-medium flex-1 sm:flex-none text-center
                  ${activeTab === index
                                            ? "bg-primary text-white"
                                            : "bg-gray-100 text-gray-700"
                                        }`}
                                >
                                    {label}
                                </button>
                            )
                        )}
                    </div>

                    {/* ---- STEP SECTIONS ---- */}
                    {activeTab === 0 && (
                        <CustomerDetailsSection
                            mode="create"
                            customer={customer}
                            address={address}
                            onSelectCustomer={(c) => {
                                setCustomer(c);
                                setAddress(null);
                            }}
                            onSelectAddress={setAddress}
                            onContinue={() => goNext()}
                            onOpenSelectCustomer={() => setDrawerCustomer(true)}
                        />
                    )}

                    {activeTab === 1 && (
                        <BookingDetailsSection
                            items={items}
                            setItems={setItems}
                            customer={customer}
                            scheduledDate={scheduledDate}
                            scheduledSlot={scheduledSlot}
                            setScheduledDate={setScheduledDate}
                            setScheduledSlot={setScheduledSlot}
                            onOpenTestsDrawer={() => setDrawerTests(true)}
                            onBack={goBack}
                            onContinue={goNext}
                        />
                    )}

                    {activeTab === 2 && (
                        <ReviewSection
                            mode="create"
                            onAdminDiscountChange={(v)=>setAdminDiscount(v)}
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
                            onSubmit={handleCreateBooking}
                            isLoading={isLoading}
                        />

                    )}
                </main>
            </div>

            {/* Drawers */}
            <CustomerAddressDrawer
                open={drawerCustomer}
                onClose={() => setDrawerCustomer(false)}
                onSelectCustomer={(c) => {
                    setCustomer(c);
                    setAddress(null);
                }}
                onSelectAddress={setAddress}
            />

            {customer && (
                <PatientTestsDrawer
                    open={drawerTests}
                    onClose={() => setDrawerTests(false)}
                    customer={customer}
                    items={items}
                    setItems={setItems}
                    onOpenAddPatient={() => setOpenPatientDrawer(true)}
                    refreshKey={refreshKey}
                />
            )}
            <FormDrawer
                open={openPatientDrawer}
                onClose={() => setOpenPatientDrawer(false)}
                heading="Add Patients"
                apiUrl="/crm/patients/"
                method="POST"
                initialData={{user:customer?.id}}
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
                    setRefreshKey(k=>k+1)
                }}
            />
        </div>
    );
};

export default BookingCreate;
