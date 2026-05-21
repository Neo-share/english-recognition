import { prisma } from '@repo/db'
import type { Prisma } from '@prisma/client'
import type { CreateOrderInput, Order, OrderListInput, OrderStatus } from '@repo/shared'
import { TRPCError } from '@trpc/server'

export async function listOrders(
  userId: string,
  input: OrderListInput,
): Promise<{ items: Order[]; total: number; page: number; pageSize: number }> {
  const { page, pageSize, status } = input

  const where = {
    userId,
    ...(status && { status }),
  }

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: 'desc' },
      include: { product: true },
    }),
    prisma.order.count({ where }),
  ])

  return { items, total, page, pageSize }
}

export async function getOrderById(userId: string, id: string): Promise<Order> {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { product: true },
  })

  if (!order) {
    throw new TRPCError({ code: 'NOT_FOUND', message: '订单不存在' })
  }

  if (order.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: '无权访问该订单' })
  }

  return order
}

export async function createOrder(userId: string, input: CreateOrderInput): Promise<Order> {
  const { productId, quantity = 1 } = input

  const product = await prisma.product.findUnique({
    where: { id: productId },
  })

  if (!product) {
    throw new TRPCError({ code: 'NOT_FOUND', message: '商品不存在' })
  }

  if (product.status !== 'ACTIVE') {
    throw new TRPCError({ code: 'BAD_REQUEST', message: '商品已下架' })
  }

  const totalAmount = product.price * quantity

  const order = await prisma.order.create({
    data: {
      userId,
      productId,
      quantity,
      totalAmount,
    },
    include: { product: true },
  })

  return order
}

export async function updateOrderStatus(
  userId: string,
  id: string,
  status: OrderStatus,
): Promise<Order> {
  const order = await prisma.order.findUnique({
    where: { id },
  })

  if (!order) {
    throw new TRPCError({ code: 'NOT_FOUND', message: '订单不存在' })
  }

  if (order.userId !== userId) {
    throw new TRPCError({ code: 'FORBIDDEN', message: '无权修改该订单' })
  }

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: { status },
    include: { product: true },
  })

  return updatedOrder
}

export async function listOrdersForAdmin(
  input: OrderListInput,
): Promise<{ items: Order[]; total: number; page: number; pageSize: number }> {
  const { page, pageSize, status } = input

  const where: Prisma.OrderWhereInput = {
    ...(status && { status }),
  }

  const [items, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: 'desc' },
      include: { product: true },
    }),
    prisma.order.count({ where }),
  ])

  return { items, total, page, pageSize }
}
