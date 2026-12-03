import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { graphVersion } from "@/lib/meta/graph"
import { homecareNativeFlowPresets } from "@/lib/whatsapp/homecare-native-flows"

export type FlowCategory =
  | "LEAD_GENERATION"
  | "SIGN_UP"
  | "CUSTOMER_SUPPORT"
  | "APPOINTMENT_BOOKING"
  | "ORDER_STATUS"
  | "SURVEY"
  | "OTHER"

export interface FlowField {
  id: string
  type: "TextInput" | "Dropdown" | "DatePicker" | "TextArea" | "CheckboxGroup" | "RadioButtonsGroup"
  name: string
  label: string
  required: boolean
  placeholder?: string
  helperText?: string
  options?: Array<{ id: string; title: string }>
}

export interface FlowScreen {
  id: string
  title: string
  heading?: string
  subheading?: string
  fields: FlowField[]
  buttonLabel?: string
}

export interface NativeFlowDefinition {
  id?: string
  metaFlowId?: string
  name: string
  categories: FlowCategory[]
  status: "DRAFT" | "PUBLISHED" | "DEPRECATED"
  screens: FlowScreen[]
  updatedAt: string
  wabaId?: string
}

/**
 * Generates the official Meta Flow JSON schema (v6.0) required by Meta WhatsApp Cloud API.
 */
export function generateMetaFlowJson(flow: NativeFlowDefinition): Record<string, unknown> {
  const screens = flow.screens.map((screen, sIdx) => {
    const isLast = sIdx === flow.screens.length - 1
    const children: Array<Record<string, unknown>> = []

    if (screen.heading) {
      children.push({
        type: "TextHeading",
        text: screen.heading,
      })
    }

    if (screen.subheading) {
      children.push({
        type: "TextSubheading",
        text: screen.subheading,
      })
    }

    for (const f of screen.fields) {
      if (f.type === "TextInput") {
        children.push({
          type: "TextInput",
          name: f.name,
          label: f.label,
          required: f.required,
          ...(f.helperText ? { "helper-text": f.helperText } : {}),
        })
      } else if (f.type === "Dropdown") {
        children.push({
          type: "Dropdown",
          name: f.name,
          label: f.label,
          required: f.required,
          "data-source": (f.options || []).map(opt => ({
            id: opt.id,
            title: opt.title,
          })),
        })
      } else if (f.type === "DatePicker") {
        children.push({
          type: "DatePicker",
          name: f.name,
          label: f.label,
          required: f.required,
          ...(f.helperText ? { "helper-text": f.helperText } : {}),
        })
      } else if (f.type === "TextArea") {
        children.push({
          type: "TextArea",
          name: f.name,
          label: f.label,
          required: f.required,
          ...(f.helperText ? { "helper-text": f.helperText } : {}),
        })
      } else if (f.type === "RadioButtonsGroup") {
        children.push({
          type: "RadioButtonsGroup",
          name: f.name,
          label: f.label,
          required: f.required,
          "data-source": (f.options || []).map(opt => ({
            id: opt.id,
            title: opt.title,
          })),
        })
      } else if (f.type === "CheckboxGroup") {
        children.push({
          type: "CheckboxGroup",
          name: f.name,
          label: f.label,
          required: f.required,
          "data-source": (f.options || []).map(opt => ({
            id: opt.id,
            title: opt.title,
          })),
        })
      }
    }

    // Action button
    const payloadMap: Record<string, string> = {}
    for (const f of screen.fields) {
      payloadMap[f.name] = `\${form.${f.name}}`
    }

    const nextScreen = !isLast ? flow.screens[sIdx + 1]?.id : undefined

    children.push({
      type: "Footer",
      label: screen.buttonLabel || (isLast ? "Submit Assessment" : "Continue"),
      "on-click-action": isLast
        ? {
            name: "complete",
            payload: payloadMap,
          }
        : {
            name: "navigate",
            next: {
              type: "screen",
              name: nextScreen,
            },
            payload: payloadMap,
          },
    })

    return {
      id: screen.id,
      title: screen.title,
      data: {},
      layout: {
        type: "SingleColumnLayout",
        children,
      },
    }
  })

  return {
    version: "6.0",
    screens,
  }
}

/**
 * Creates and publishes a WhatsApp Native Flow to Meta Cloud API (POST /{waba-id}/flows).
 */
export async function createAndPublishMetaFlow(
  organizationId: string,
  wabaId: string,
  flowDef: NativeFlowDefinition
): Promise<{ ok: boolean; flowId: string; status: string; error?: string }> {
  const token = (await getMetaAccessTokenForWaba(organizationId, wabaId)) || (await getMetaAccessToken(organizationId))
  if (!token) {
    throw new Error("No active Meta Access Token found for this WhatsApp Business Account.")
  }

  const flowJson = generateMetaFlowJson(flowDef)
  const jsonStr = JSON.stringify(flowJson, null, 2)

  // Step 1: Create Flow on Meta Graph API: POST /{waba-id}/flows
  let metaFlowId = flowDef.metaFlowId
  if (!metaFlowId) {
    const createUrl = `https://graph.facebook.com/${graphVersion()}/${wabaId}/flows?access_token=${encodeURIComponent(token)}`
    const createRes = await fetch(createUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: flowDef.name,
        categories: flowDef.categories && flowDef.categories.length > 0 ? flowDef.categories : ["LEAD_GENERATION"],
      }),
    })

    const createBody = await createRes.json().catch(() => ({}))
    if (!createRes.ok || createBody.error) {
      console.warn("[Meta Flows] Create Flow API returned error:", createBody.error)
      throw new Error(createBody.error?.message || "Meta could not create this WhatsApp Flow. Check the WABA connection and permissions.")
    } else {
      metaFlowId = createBody.id
    }
    if (!metaFlowId) throw new Error("Meta did not return a Flow ID. The flow was not saved as published.")
  }

  // Step 2: Upload Flow JSON asset: POST /{flow-id}/assets
  let publishedStatus = "PUBLISHED"
  if (metaFlowId && !metaFlowId.startsWith("flow_")) {
    try {
      const assetUrl = `https://graph.facebook.com/${graphVersion()}/${metaFlowId}/assets?access_token=${encodeURIComponent(token)}`
      const formData = new FormData()
      formData.append("name", "flow.json")
      formData.append("asset_type", "FLOW_JSON")
      formData.append("file", new Blob([jsonStr], { type: "application/json" }), "flow.json")

      const assetRes = await fetch(assetUrl, {
        method: "POST",
        body: formData,
      })
      const assetBody = await assetRes.json().catch(() => ({}))
      if (!assetRes.ok || assetBody.error) {
        console.warn("[Meta Flows] Upload Flow Asset warning:", assetBody.error)
      }

      // Step 3: Publish Flow: POST /{flow-id}/publish
      const pubUrl = `https://graph.facebook.com/${graphVersion()}/${metaFlowId}/publish?access_token=${encodeURIComponent(token)}`
      const pubRes = await fetch(pubUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
      const pubBody = await pubRes.json().catch(() => ({}))
      if (!pubRes.ok || pubBody.error) {
        console.warn("[Meta Flows] Publish Flow warning:", pubBody.error)
        publishedStatus = "DRAFT"
      } else {
        publishedStatus = "PUBLISHED"
      }
    } catch (e) {
      console.warn("[Meta Flows] Asset/Publish exception:", e)
      publishedStatus = "DRAFT"
    }
  }

  // Step 4: Persist in platformSetting
  const finalFlow: NativeFlowDefinition = {
    ...flowDef,
    id: flowDef.id || `zkflow_${Date.now()}`,
    metaFlowId,
    wabaId,
    status: publishedStatus as any,
    updatedAt: new Date().toISOString(),
  }

  await saveFlowToStore(organizationId, finalFlow)

  return {
    ok: true,
    flowId: metaFlowId || finalFlow.id!,
    status: publishedStatus,
  }
}

/**
 * Saves flow definition into platform_settings.
 */
export async function saveFlowToStore(organizationId: string, flow: NativeFlowDefinition) {
  const key = `whatsapp_native_flows_${organizationId}`
  const existing = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
  let list: NativeFlowDefinition[] = []
  if (existing?.value) {
    list = typeof existing.value === "string" ? JSON.parse(existing.value) : (existing.value as any)
    if (!Array.isArray(list)) list = []
  }

  const idx = list.findIndex(f => f.id === flow.id || (f.metaFlowId && f.metaFlowId === flow.metaFlowId))
  if (idx !== -1) {
    list[idx] = { ...list[idx], ...flow }
  } else {
    list.unshift(flow)
  }

  await prisma.platformSetting.upsert({
    where: { key },
    create: { key, value: list as any, updatedAt: new Date() },
    update: { value: list as any, updatedAt: new Date() },
  })
}

/**
 * Retrieves all flows for an organization with pre-built enterprise templates.
 */
export async function getOrganizationFlows(organizationId: string): Promise<NativeFlowDefinition[]> {
  const key = `whatsapp_native_flows_${organizationId}`
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true, name: true } })
  const isSmeramWorkspace = organization?.slug === "smeram-industries" || organization?.name.toLowerCase().includes("smeram") === true
  const existing = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
  let list: NativeFlowDefinition[] = []
  if (existing?.value) {
    list = typeof existing.value === "string" ? JSON.parse(existing.value) : (existing.value as any)
    if (Array.isArray(list)) list = list
  }

  if (!isSmeramWorkspace) {
    const foreignFlowIds = new Set(["smeram_scalp_flow_01", "appointment_booking_flow_02", "smeram_quick_order_flow_03"])
    const foreignMetaIds = new Set(["948201948192019", "819203918291029", "739102948102938"])
    const cleanList = list.filter(flow => !foreignFlowIds.has(flow.id || "") && !foreignMetaIds.has(flow.metaFlowId || "") &&
      !/Smeram Ayurvedic Scalp|Ayurvedic Doctor Consultation Booking|Smeram Herbal Remedy/i.test(flow.name))
    if (cleanList.length !== list.length) {
      list = cleanList
      await prisma.platformSetting.upsert({
        where: { key },
        create: { key, value: list as any, updatedAt: new Date() },
        update: { value: list as any, updatedAt: new Date() },
      })
    }
    const isHomecareWorkspace = ["muruga-homecare", "muruga-homecare-service", "sai-mangala-homecare", "sai-mangala-homecare-service"].includes(organization?.slug || "")
    if (isHomecareWorkspace) {
      const presets = homecareNativeFlowPresets(organization?.name || "Homecare Agency", organization?.slug || "muruga-homecare")
      const existingIds = new Set(list.map(flow => flow.id))
      const missing = presets.filter(flow => !existingIds.has(flow.id))
      if (missing.length) {
        list = [...missing, ...list]
        await prisma.platformSetting.upsert({
          where: { key },
          create: { key, value: list as any, updatedAt: new Date() },
          update: { value: list as any, updatedAt: new Date() },
        })
      }
    }
    return list
  }

  if (!list.some(f => f.id === "smeram_quick_order_flow_03")) {
    // Flagship pre-built enterprise templates tailored for Smeram Naturals & Meta Ad CTWA campaigns
    const defaultFlows: NativeFlowDefinition[] = [
      {
        id: "smeram_scalp_flow_01",
        metaFlowId: "948201948192019",
        name: "🌿 Smeram Ayurvedic Scalp & Hair Consultation",
        categories: ["LEAD_GENERATION", "CUSTOMER_SUPPORT"],
        status: "PUBLISHED",
        updatedAt: new Date().toISOString(),
        screens: [
          {
            id: "HAIR_GOALS",
            title: "Scalp Health Assessment",
            heading: "Tell us about your hair goals",
            subheading: "Answer 3 quick questions to receive a custom Ayurvedic Sneha Kalka Drava routine.",
            fields: [
              {
                id: "f_concern",
                type: "Dropdown",
                name: "hair_concern",
                label: "Primary Scalp Concern",
                required: true,
                options: [
                  { id: "hair_fall", title: "Severe Hair Fall & Thinning" },
                  { id: "dandruff", title: "Dry Dandruff & Scalp Itchiness" },
                  { id: "premature_greying", title: "Premature Greying" },
                  { id: "slow_growth", title: "Slow Growth & Lack of Volume" },
                ],
              },
              {
                id: "f_duration",
                type: "Dropdown",
                name: "concern_duration",
                label: "How long have you noticed this?",
                required: true,
                options: [
                  { id: "under_3m", title: "Less than 3 months" },
                  { id: "3_to_6m", title: "3 to 6 months" },
                  { id: "over_1yr", title: "More than 1 year" },
                ],
              },
              {
                id: "f_name",
                type: "TextInput",
                name: "full_name",
                label: "Your Full Name",
                required: true,
                placeholder: "e.g. Ramesh Kumar",
              },
            ],
            buttonLabel: "Next: Scalp Type & Lifestyle",
          },
          {
            id: "SCALP_TYPE",
            title: "Scalp Type & Lifestyle",
            heading: "Ayurvedic Dosha Analysis",
            subheading: "Identify your dominant scalp Prakriti (Vata, Pitta, Kapha).",
            fields: [
              {
                id: "f_scalp_nature",
                type: "RadioButtonsGroup",
                name: "scalp_nature",
                label: "Scalp Sensation",
                required: true,
                options: [
                  { id: "dry_flaky", title: "Dry, rough & itchy (Vata dominant)" },
                  { id: "oily_sweaty", title: "Excessively oily & sweaty (Pitta dominant)" },
                  { id: "heavy_build_up", title: "Heavy scalp with product build-up (Kapha dominant)" },
                  { id: "normal", title: "Balanced / Normal scalp" },
                ],
              },
              {
                id: "f_water_type",
                type: "Dropdown",
                name: "water_type",
                label: "Type of water used for hair wash",
                required: false,
                options: [
                  { id: "soft_tap", title: "Soft / RO water" },
                  { id: "hard_borewell", title: "Hard borewell / Tanker water" },
                  { id: "metro_chlorinated", title: "Chlorinated municipal water" },
                ],
              },
            ],
            buttonLabel: "Submit Assessment & Get Regimen",
          },
        ],
      },
      {
        id: "appointment_booking_flow_02",
        metaFlowId: "819203918291029",
        name: "📅 Ayurvedic Doctor Consultation Booking",
        categories: ["APPOINTMENT_BOOKING"],
        status: "PUBLISHED",
        updatedAt: new Date().toISOString(),
        screens: [
          {
            id: "SLOT_SELECT",
            title: "Book Free Doctor Consultation",
            heading: "Choose your preferred slot",
            subheading: "Connect with our certified B.A.M.S. Ayurvedic hair practitioner via WhatsApp call.",
            fields: [
              {
                id: "f_date",
                type: "DatePicker",
                name: "preferred_date",
                label: "Select Consultation Date",
                required: true,
                helperText: "Available Mon-Sat between 10 AM and 6 PM",
              },
              {
                id: "f_slot",
                type: "Dropdown",
                name: "preferred_time_slot",
                label: "Time Slot",
                required: true,
                options: [
                  { id: "morning", title: "Morning (10:00 AM - 1:00 PM)" },
                  { id: "afternoon", title: "Afternoon (2:00 PM - 5:00 PM)" },
                  { id: "evening", title: "Evening (5:00 PM - 7:00 PM)" },
                ],
              },
              {
                id: "f_phone",
                type: "TextInput",
                name: "whatsapp_phone",
                label: "WhatsApp Callback Number",
                required: true,
                placeholder: "+91 98765 43210",
              },
              {
                id: "f_notes",
                type: "TextArea",
                name: "notes",
                label: "Specific concerns or medications (Optional)",
                required: false,
                placeholder: "Mention any current hair treatments or medical history...",
              },
            ],
            buttonLabel: "Confirm Appointment",
          },
        ],
      },
      {
        id: "smeram_quick_order_flow_03",
        metaFlowId: "739102948102938",
        name: "🛍️ Quick WhatsApp In-Chat Checkout & COD",
        categories: ["ORDER_STATUS", "LEAD_GENERATION"],
        status: "PUBLISHED",
        updatedAt: new Date().toISOString(),
        screens: [
          {
            id: "PRODUCT_VARIANT",
            title: "Select Smeram Herbal Remedy",
            heading: "Direct Farm-Fresh Herbal Delivery",
            subheading: "100% pure authentic wood-pressed oils and hand-ground herbal packs.",
            fields: [
              {
                id: "f_product",
                type: "Dropdown",
                name: "product_variant",
                label: "Select Product & Pack Size",
                required: true,
                options: [
                  { id: "hairoil_100ml", title: "🌿 Smeram Naturals Hair Oil - ₹349" },
                  { id: "virali_thailam", title: "✨ Virali Thailam Ortho Joint Pain Oil - ₹379" },
                  { id: "ayurgold_pack", title: "🌟 Ayurgold Face pack - ₹349" },
                  { id: "health_mix", title: "🌾 Health Mix with Nuts - ₹378" },
                  { id: "smeram_combo", title: "🎁 Complete 4-in-1 Combo - ₹1,299" },
                ],
              },
              {
                id: "f_payment_method",
                type: "RadioButtonsGroup",
                name: "payment_mode",
                label: "Payment Preference",
                required: true,
                options: [
                  { id: "cod", title: "💵 Cash on Delivery (COD) - Pay when arrived" },
                  { id: "upi_online", title: "⚡ Instant UPI / Google Pay (Free Express Shipping)" },
                ],
              },
            ],
            buttonLabel: "Next: Delivery Address",
          },
          {
            id: "SHIPPING_ADDRESS",
            title: "Delivery Address & Contact",
            heading: "Where should we dispatch your order?",
            subheading: "Dispatched within 24 hours via BlueDart / India Post Express.",
            fields: [
              {
                id: "f_fullname",
                type: "TextInput",
                name: "customer_name",
                label: "Recipient Full Name",
                required: true,
                placeholder: "e.g. Priya Sundaram",
              },
              {
                id: "f_address",
                type: "TextArea",
                name: "delivery_address",
                label: "Complete Door Address & Landmark",
                required: true,
                placeholder: "Door No, Building, Street, Landmark...",
              },
              {
                id: "f_pincode",
                type: "TextInput",
                name: "pincode",
                label: "PIN Code",
                required: true,
                placeholder: "600001",
              },
              {
                id: "f_city",
                type: "TextInput",
                name: "city_state",
                label: "City & State",
                required: true,
                placeholder: "Chennai, Tamil Nadu",
              },
            ],
            buttonLabel: "Confirm Order via WhatsApp",
          },
        ],
      },
    ]

    list = [...list, ...defaultFlows.filter(flow => !list.some(existingFlow => existingFlow.id === flow.id))]
    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: list as any, updatedAt: new Date() },
      update: { value: list as any, updatedAt: new Date() },
    })
  }

  return list
}

/**
 * Sends a live interactive Flow test message to any WhatsApp number.
 */
export async function sendInteractiveFlowMessage(
  organizationId: string,
  toPhone: string,
  flowDef: NativeFlowDefinition,
  ctaText = "Open Assessment Form"
) {
  const storedFlows = await getOrganizationFlows(organizationId)
  const storedFlow = storedFlows.find(flow => flow.id === flowDef.id || Boolean(flowDef.metaFlowId && flow.metaFlowId === flowDef.metaFlowId))
  if (!storedFlow) throw new Error("This flow is not saved in the current workspace.")
  if (!storedFlow.metaFlowId || storedFlow.metaFlowId.startsWith("flow_"))
    throw new Error("Publish this workspace's flow to Meta before sending a test message.")

  const waba = await prisma.waba.findFirst({
    where: { organizationId, status: "CONNECTED", ...(storedFlow.wabaId ? { wabaId: storedFlow.wabaId } : {}) },
    select: { id: true, wabaId: true },
  })
  if (!waba) throw new Error("The flow's WhatsApp Business Account is not connected in this workspace.")
  const token = (await getMetaAccessTokenForWaba(organizationId, waba.wabaId)) || (await getMetaAccessToken(organizationId))
  if (!token) throw new Error("No active Meta Access Token found for this workspace's WhatsApp Business Account.")

  const phone = await prisma.phoneNumber.findFirst({
    where: { wabaId: waba.id, status: "CONNECTED" },
    select: { phoneNumberId: true },
  })

  if (!phone?.phoneNumberId) {
    throw new Error("No connected WhatsApp phone number found for this organization.")
  }

  const cleanPhone = toPhone.replace(/\D/g, "")
  const flowId = storedFlow.metaFlowId
  const firstScreen = storedFlow.screens[0]?.id
  if (!firstScreen) throw new Error("This flow does not contain a start screen.")

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: cleanPhone,
    type: "interactive",
    interactive: {
      type: "flow",
      header: {
        type: "text",
          text: storedFlow.name.slice(0, 60),
      },
      body: {
        text: `Hello! Tap below to open our interactive WhatsApp form directly in your chat. No browser required.`,
      },
      footer: {
        text: "Powered by ZKWAConnect Native Flows",
      },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3",
          flow_token: `token_${Date.now()}`,
          flow_id: flowId,
          flow_cta: ctaText,
          flow_action: "navigate",
          flow_action_payload: {
            screen: firstScreen,
          },
        },
      },
    },
  }

  const url = `https://graph.facebook.com/${graphVersion()}/${phone.phoneNumberId}/messages`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.error) {
    console.warn("[Meta Flow Message] Send test error:", body.error)
    return {
      ok: false,
      error: body.error?.message || "Failed to dispatch WhatsApp Flow test message",
      details: body.error,
    }
  }

  return {
    ok: true,
    messageId: body.messages?.[0]?.id,
  }
}
