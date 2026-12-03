import type { NativeFlowDefinition } from "@/lib/whatsapp/flows"

const serviceRequest: NativeFlowDefinition = {
  name: "Homecare Service Request",
  categories: ["LEAD_GENERATION"],
  status: "DRAFT",
  updatedAt: new Date(0).toISOString(),
  screens: [{ id: "SERVICE_REQUEST", title: "Homecare service request", heading: "Tell us what care you need",
    subheading: "The agency team will confirm caregiver availability and pricing.", buttonLabel: "Send service request", fields: [
      { id: "customer_name", type: "TextInput", name: "customer_name", label: "Your name", required: true },
      { id: "request_consent", type: "CheckboxGroup", name: "service_contact_consent", label: "Permission to handle this enquiry", required: true,
        options: [{ id: "agree_contact", title: "I agree that this agency may use these details to respond to my service enquiry." }] },
      { id: "service_type", type: "Dropdown", name: "service_type", label: "Service needed (Home Care / Home Nursing)", required: true, options: [
        { id: "cook", title: "Home Care - Cook" }, { id: "baby_care", title: "Home Care - Baby Care" }, { id: "maid", title: "Home Care - Maid" },
        { id: "elderly_care", title: "Home Nursing - Elderly Care" }, { id: "home_nursing", title: "Home Nursing - Home Nursing" }, { id: "physiotherapy", title: "Home Nursing - Physiotherapy (part-time only)" },
      ] },
      { id: "meal_preference", type: "Dropdown", name: "meal_preference", label: "Meals needed (for Cook; otherwise leave blank)", required: false, options: [
        { id: "vegetarian", title: "Vegetarian" }, { id: "non_vegetarian", title: "Non-vegetarian" }, { id: "both", title: "Both" },
      ] },
      { id: "family_size", type: "TextInput", name: "family_size", label: "Family size (for Cook; optional)", required: false },
      { id: "preferred_timing", type: "Dropdown", name: "preferred_timing", label: "Preferred timing (optional)", required: false, options: [
        { id: "morning", title: "Morning" }, { id: "afternoon", title: "Afternoon" }, { id: "evening", title: "Evening" },
      ] },
      { id: "dietary_needs", type: "TextInput", name: "dietary_needs", label: "Dietary needs (optional)", required: false },
      { id: "days_per_week", type: "Dropdown", name: "days_per_week", label: "Baby Care days per week (optional)", required: false, options: [
        { id: "1", title: "1 day" }, { id: "2", title: "2 days" }, { id: "3", title: "3 days" }, { id: "4", title: "4 days" },
        { id: "5", title: "5 days" }, { id: "6", title: "6 days" }, { id: "7", title: "7 days" }, { id: "decide_later", title: "Decide later" },
      ] },
      { id: "requirements", type: "TextArea", name: "requirements", label: "Service and household requirements (do not include diagnosis or medical records)", required: true,
        helperText: "For clinical details, a qualified agency staff member will contact you through an appropriate private channel." },
      { id: "schedule", type: "Dropdown", name: "schedule", label: "Preferred hours (physiotherapy is part-time only)", required: true, options: [
        { id: "part_time_2", title: "Part-time - 2 hours" }, { id: "part_time_4", title: "Part-time - 4 hours" }, { id: "part_time_6", title: "Part-time - 6 hours" },
        { id: "full_time_8", title: "Full-time - 8 hours" }, { id: "full_time_10", title: "Full-time - 10 hours" },
        { id: "full_time_12", title: "Full-time - 12 hours" }, { id: "live_in_24", title: "Home stay / live-in - 24 hours" },
      ] },
      { id: "physiotherapy_hours", type: "Dropdown", name: "physiotherapy_hours", label: "Physiotherapy part-time hours (optional)", required: false, options: [
        { id: "2", title: "2 hours" }, { id: "4", title: "4 hours" }, { id: "6", title: "6 hours" },
      ] },
      { id: "service_area", type: "TextInput", name: "service_area", label: "Area in Chennai", required: true },
      { id: "start_date", type: "Dropdown", name: "start_date", label: "When would you like the service to start?", required: true, options: [
        { id: "immediate", title: "Immediate" }, { id: "two_three_days", title: "In 2-3 days" }, { id: "one_week", title: "In 1 week" },
        { id: "ten_days", title: "In 10 days" }, { id: "one_month", title: "In 1 month" }, { id: "just_enquiry", title: "Just enquiry" },
      ] },
      { id: "marketing_consent", type: "CheckboxGroup", name: "marketing_consent", label: "Optional WhatsApp marketing consent", required: false,
        helperText: "Your service enquiry will be handled either way.", options: [
          { id: "accept_marketing", title: "I agree to receive occasional service updates and offers on WhatsApp." },
        ] },
    ] }],
}

const jobSeeker: NativeFlowDefinition = {
  name: "Homecare Job Seeker Registration",
  categories: ["SIGN_UP"],
  status: "DRAFT",
  updatedAt: new Date(0).toISOString(),
  screens: [{ id: "JOB_SEEKER_REGISTRATION", title: "Job seeker registration", heading: "Register for homecare work",
    subheading: "The agency team will review your details and explain any verification steps.", buttonLabel: "Submit registration", fields: [
      { id: "candidate_name", type: "TextInput", name: "candidate_name", label: "Full name", required: true },
      { id: "application_consent", type: "CheckboxGroup", name: "service_contact_consent", label: "Permission to handle this application", required: true,
        options: [{ id: "agree_contact", title: "I agree that this agency may use these details to respond to my job application." }] },
      { id: "candidate_age", type: "TextInput", name: "candidate_age", label: "Age", required: true },
      { id: "job_role", type: "Dropdown", name: "job_role", label: "Role you are applying for", required: true, options: [
        { id: "cook", title: "Cook" }, { id: "baby_care", title: "Baby Care" }, { id: "maid", title: "Maid" },
        { id: "elderly_care", title: "Elderly Care" }, { id: "home_nursing", title: "Home Nursing" }, { id: "physiotherapy", title: "Physiotherapy" },
      ] },
      { id: "experience", type: "TextArea", name: "experience", label: "Work experience and references", required: true },
      { id: "work_area", type: "TextInput", name: "work_area", label: "Current and preferred work areas", required: true },
      { id: "work_type", type: "RadioButtonsGroup", name: "work_type", label: "Work preference", required: true, options: [
        { id: "part_time", title: "Part-time" }, { id: "full_time", title: "Full-time" }, { id: "live_in", title: "Live-in" },
      ] },
      { id: "languages", type: "TextInput", name: "languages", label: "Languages spoken", required: true },
      { id: "expected_pay", type: "TextInput", name: "expected_pay", label: "Expected pay", required: true },
      { id: "joining_date", type: "TextInput", name: "joining_date", label: "When can you join?", required: true },
      { id: "marketing_consent", type: "CheckboxGroup", name: "marketing_consent", label: "Optional WhatsApp updates", required: false,
        helperText: "Your job application will be handled either way.", options: [
          { id: "accept_marketing", title: "I agree to receive occasional homecare job and service updates on WhatsApp." },
        ] },
    ] }],
}

export function homecareNativeFlowPresets(workspaceName: string, slug: string): NativeFlowDefinition[] {
  const prefix = slug.startsWith("sai-mangala") ? "sai_mangala" : "muruga"
  const brand = workspaceName.replace(/\s+Homecare Service$/i, "").trim() || workspaceName
  return [
    { ...serviceRequest, id: `${prefix}_homecare_service_request`, name: `${brand} Homecare Service Request`, updatedAt: new Date().toISOString(), screens: serviceRequest.screens.map(screen => ({ ...screen, fields: screen.fields.map(field => ({ ...field })) })) },
    { ...jobSeeker, id: `${prefix}_homecare_job_seeker`, name: `${brand} Homecare Job Seeker Registration`, updatedAt: new Date().toISOString(), screens: jobSeeker.screens.map(screen => ({ ...screen, fields: screen.fields.map(field => ({ ...field })) })) },
  ]
}
