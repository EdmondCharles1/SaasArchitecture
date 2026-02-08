import { model } from "@medusajs/framework/utils"
import { Column } from "typeorm"

/**
 * Tenant Model
 * Represents a multi-tenant SaaS organization
 */
@model()
export class Tenant {
  @Column({ primary: true, type: "uuid" })
  id: string

  @Column({ type: "varchar", length: 255, unique: true })
  slug: string

  @Column({ type: "varchar", length: 255 })
  name: string

  @Column({ type: "varchar", length: 255, nullable: true })
  email: string

  @Column({ type: "varchar", length: 20, nullable: true })
  phone: string

  @Column({ type: "jsonb", default: {} })
  payment_config: Record<string, any>

  @Column({ type: "varchar", length: 3, default: "HTG" })
  currency_code: string

  @Column({ type: "varchar", length: 2, default: "HT" })
  country_code: string

  @Column({ type: "varchar", length: 50, default: "America/Port-au-Prince" })
  timezone: string

  @Column({
    type: "varchar",
    length: 50,
    default: "active",
    check: `status IN ('active', 'suspended', 'archived')`,
  })
  status: "active" | "suspended" | "archived"

  @Column({ type: "boolean", default: true })
  is_active: boolean

  @Column({ type: "timestamp", default: () => "NOW()" })
  created_at: Date

  @Column({ type: "timestamp", default: () => "NOW()", onUpdate: "NOW()" })
  updated_at: Date
}
