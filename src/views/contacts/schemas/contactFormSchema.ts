import { z } from 'zod';

import { createPhoneSchema, REQUIRED_PHONE_ERROR } from '@/utils/phone';
import type { PhoneMode } from '@/utils/phone';

const requiredPrincipalPhone = 'El teléfono principal es obligatorio.';
const personPhoneInput = z.string(REQUIRED_PHONE_ERROR);

const contactPersonInput = z.object({
  id: z.string().optional(),
  nombre: z.string().min(3, 'El nombre debe tener al menos 3 caracteres'),
  cargo: z.string().min(2, 'El cargo es obligatorio'),
  telefono: personPhoneInput,
  email: z.string().email('Correo inválido').or(z.literal('')),
  rol: z.enum([
    'REPRESENTANTE_LEGAL',
    'PAGOS_RETENCIONES',
    'COMPRAS',
    'VENTAS',
    'OPERATIVO',
    'ADMINISTRATIVO'
  ]),
  is_principal: z.boolean().default(false),
  cedula_identidad: z.string().optional()
});

const requiredPhoneSchema = (mode: PhoneMode, requiredMessage?: string) =>
  createPhoneSchema({ mode, required: true, requiredMessage }).pipe(z.string());

const personPhoneSchema = requiredPhoneSchema('VE');
const internationalPersonPhoneSchema = requiredPhoneSchema('INTERNATIONAL');

export const contactPersonSchema = contactPersonInput.extend({
  telefono: personPhoneSchema
});

const contactPhones = {
  NACIONAL: z.object({
    telefono_principal: requiredPhoneSchema('VE', requiredPrincipalPhone),
    contactos_referentes: z.array(z.object({ telefono: personPhoneSchema }))
  }),
  EXTRANJERO: z.object({
    telefono_principal: requiredPhoneSchema('INTERNATIONAL', requiredPrincipalPhone),
    contactos_referentes: z.array(z.object({ telefono: internationalPersonPhoneSchema }))
  })
};

export const entityAddressSchema = z.object({
  id: z.string().optional(),
  tipo: z.enum(['FISCAL', 'ENTREGA', 'FACTURACION']),
  direccion: z.string().min(5, 'Dirección requerida'),
  ciudad: z.string().min(2, 'Ciudad requerida'),
  estado: z.string().min(2, 'Estado requerido'),
  pais: z.string().default('Venezuela'),
  codigo_postal: z.string().optional(),
  is_predeterminada: z.boolean().default(false)
});

export const terceroFormSchema = z.object({
  codigo: z.string().optional(),
  origen: z.enum(['NACIONAL', 'EXTRANJERO']).default('NACIONAL'),
  tipo: z.enum(['EMPRESA', 'INDIVIDUAL']),
  nombre_razon_social: z.string().min(3, 'El nombre o razón social es obligatorio'),
  nombre_comercial: z.string().optional(),
  identificacion: z.string().min(5, 'Documento de identidad / RIF obligatorio'),
  is_cliente: z.boolean().default(false),
  is_proveedor: z.boolean().default(false),
  is_contacto: z.boolean().default(false),
  telefono_principal: z.string(requiredPrincipalPhone),
  email_principal: z.string().email('Correo electrónico principal inválido').or(z.literal('')),
  direccion: z.string().min(4, 'La dirección principal es obligatoria'),
  ciudad: z.string().min(2, 'La ciudad es obligatoria'),
  estado: z.string().min(2, 'El estado/provincia es obligatorio'),
  pais: z.string().min(2, 'El país es obligatorio').default('Venezuela'),
  codigo_postal: z.string().optional(),
  contactos_referentes: z.array(contactPersonInput).default([]),
  direcciones_adicionales: z.array(entityAddressSchema).default([]),
  cuenta_cxc_id: z.string().optional(),
  cuenta_cxc_nombre: z.string().optional(),
  cuenta_cxp_id: z.string().optional(),
  cuenta_cxp_nombre: z.string().optional(),
  plazo_pago_dias: z.number().optional(),
  limite_credito_usd: z.number().optional(),
  es_contribuyente_especial: z.boolean().optional(),
  porcentaje_retencion_iva: z.number().optional()
}).refine(data => data.is_cliente || data.is_proveedor || data.is_contacto, {
  message: 'Debe seleccionar al menos una relación comercial (Cliente, Proveedor o Contacto)',
  path: ['is_cliente']
}).transform((data, ctx) => {
  const phones = contactPhones[data.origen].safeParse(data);

  if (!phones.success) {
    for (const { path, message } of phones.error.issues) {
      ctx.addIssue({ code: 'custom', path, message });
    }

    return z.NEVER;
  }

  return {
    ...data,
    telefono_principal: phones.data.telefono_principal,
    contactos_referentes: data.contactos_referentes.map((person, index) => ({
      ...person,
      telefono: phones.data.contactos_referentes[index].telefono
    }))
  };
});

export type TerceroFormSchemaType = z.infer<typeof terceroFormSchema>;
