'use client'

import { Button } from '@/components/ui/button'
import { messageFromUnknown } from '@/lib/error'
import { trpc } from '@/lib/trpc/shared'
import { ShoppingCart } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

interface BuyButtonProps {
  productId: string
}

export function BuyButton({ productId }: BuyButtonProps) {
  const router = useRouter()
  const createOrderMut = trpc.order.create.useMutation({
    onSuccess: () => {
      router.push('/orders')
    },
    onError: (error) => {
      toast.error(messageFromUnknown(error, '购买失败'))
    },
  })

  const handleBuy = () => {
    createOrderMut.mutate({ productId, quantity: 1 })
  }

  return (
    <Button size="lg" className="w-full" onClick={handleBuy} disabled={createOrderMut.isPending}>
      <ShoppingCart className="mr-2" />
      {createOrderMut.isPending ? '购买中...' : '立即购买'}
    </Button>
  )
}